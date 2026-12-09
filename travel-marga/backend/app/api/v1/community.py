"""Community chat routes."""

from __future__ import annotations

import json
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.deps import get_current_user, get_supabase_service_client_dep
from app.core.logging import get_logger
from app.core.supabase import run_supabase, supabase_json_error
from app.schemas.community import (
    CommunityInviteResponse,
    CommunityMessageCreateRequest,
    CommunityMessageResponse,
)

logger = get_logger(__name__)

router = APIRouter(prefix="/community", tags=["community"])


def _profile_complete(profile: dict[str, Any] | None) -> bool:
    """Mandatory completion gate: photo + display name + home city + >=1 style + >=1 language."""
    if not profile:
        return False
    return bool(
        profile.get("avatar_url")
        and profile.get("display_name")
        and str(profile.get("display_name")).strip()
        and profile.get("home_city")
        and str(profile.get("home_city")).strip()
        and len(list(profile.get("travel_styles") or [])) >= 1
        and len(list(profile.get("languages") or [])) >= 1
    )


_COLUMN_NOT_FOUND_PATTERNS = (
    # PostgREST: Could not find the 'body' column of 'community_messages' in the schema cache
    re.compile(r"find\s+the\s+['\"]?(?P<col>[A-Za-z_][\w]*)['\"]?\s+column", re.IGNORECASE),
    # PostgREST: column "body" of relation "community_messages" does not exist
    re.compile(
        r"column\s+['\"]?(?P<col>[A-Za-z_][\w]*)['\"]?\s+(?:of\s+relation|does\s+not\b)",
        re.IGNORECASE,
    ),
)


def _strip_unknown_column(exc: Exception, payload: dict[str, Any]) -> dict[str, Any] | None:
    """If PostgREST rejected an unknown column, return ``payload`` without it.

    Returns ``None`` when the failure is not an unknown-column error so the
    caller can surface it as a clean 500 instead of silently swallowing it.
    """
    msg = supabase_json_error(exc) or str(exc)
    col: str | None = None
    for pattern in _COLUMN_NOT_FOUND_PATTERNS:
        m = pattern.search(msg)
        if m:
            col = m.group("col")
            break
    if not col or col not in payload:
        return None
    return {k: v for k, v in payload.items() if k != col}


# ---------------------------------------------------------------------------
# Community Messages
# ---------------------------------------------------------------------------


@router.get(
    "/messages",
    response_model=list[CommunityMessageResponse],
    summary="List recent community chat messages",
)
async def list_community_messages(
    user: dict[str, Any] = Depends(get_current_user),
    supabase=Depends(get_supabase_service_client_dep),
    limit: int = Query(default=100, ge=1, le=500),
) -> Any:
    """Fetch the most recent community messages, newest first.

    Every message is enriched from ``public.traveler_profiles`` so the sender
    is always identified by their real ``display_name`` (never their email
    address) and their real ``avatar_url``.
    """
    resp = await run_supabase(lambda: supabase.from_("community_messages").select(
        "id, sender_id, sender_name, sender_avatar, message_type, content, trip_id, created_at, updated_at"
    ).order("created_at", desc=True).limit(limit).execute())

    rows = resp.data or []
    if rows:
        sender_ids = list({r.get("sender_id") for r in rows if r.get("sender_id")})
        try:
            presp = await run_supabase(
                lambda: supabase.from_("traveler_profiles")
                .select("user_id, display_name, avatar_url")
                .in_("user_id", sender_ids)
                .execute()
            )
            profiles = {p.get("user_id"): p for p in (presp.data or [])}
        except Exception:  # noqa: BLE001 - table may not exist yet
            logger.warning("traveler_profiles enrichment skipped", exc_info=True)
            profiles = {}
        for r in rows:
            prof = profiles.get(r.get("sender_id"), {}) or {}
            r["sender_name"] = prof.get("display_name") or r.get("sender_name") or "Traveler"
            r["sender_avatar_url"] = prof.get("avatar_url") or r.get("sender_avatar")
            r["sender_avatar"] = r["sender_avatar_url"]  # backward-compat alias

    # Return oldest-first for chat display
    rows.reverse()
    return [CommunityMessageResponse(**r) for r in rows]


@router.post(
    "/messages",
    response_model=CommunityMessageResponse,
    status_code=201,
    summary="Send a community message or post a trip invite",
)
async def post_community_message(
    body: CommunityMessageCreateRequest,
    user: dict[str, Any] = Depends(get_current_user),
    supabase=Depends(get_supabase_service_client_dep),
) -> Any:
    """Post a text message or a trip_invite card.

    For trip_invite messages, the sender must be the owner/host of the
    referenced trip.

    Posting is gated on a complete profile (photo + display name + home city
    + at least 1 travel style + at least 1 language). Incomplete profiles
    receive ``403``.
    """
    sender_id = user["id"]

    # --- Mandatory profile-completion gate -------------------------------
    profile_resp = await run_supabase(lambda: supabase.from_("traveler_profiles").select(
        "avatar_url, display_name, home_city, travel_styles, languages"
    ).eq("user_id", sender_id).maybe_single().execute())
    if not _profile_complete(profile_resp.data or None):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Complete your profile & photo for security before posting in "
                "World Chat. Add a photo, display name, home city, travel "
                "style, and language, then try again."
            ),
        )
    caller_profile = profile_resp.data or {}

    # Real display name + photo from the traveler profile — never the email.
    sender_name = caller_profile.get("display_name") or user.get("display_name") or "Traveler"
    sender_avatar = caller_profile.get("avatar_url") or user.get("avatar_url")

    payload: dict[str, Any] = {
        "sender_id": sender_id,
        "sender_name": sender_name,
        "sender_avatar": sender_avatar,
        "sender_avatar_url": sender_avatar,
        "message_type": body.message_type,
        "content": body.content,
        "body": body.content,
    }

    if body.message_type == "trip_invite":
        if not body.trip_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="trip_id is required for trip_invite messages",
            )
        # Verify the sender is the trip owner
        trip_resp = await run_supabase(lambda: supabase.from_("trips").select(
            "id, owner_id, title, destination, start_date, end_date, travelers, budget_minor, currency, preferences, group_preference"
        ).eq("id", body.trip_id).maybe_single().execute())
        trip = trip_resp.data if trip_resp else None
        if not trip:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trip not found",
            )
        if trip["owner_id"] != sender_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the trip host can post a trip invite",
            )

        # Persist the chosen safety/group preference on the trip so every
        # invite card (and the trip itself) reflects it consistently.
        group_preference = body.group_preference or trip.get("group_preference") or "both"
        if trip.get("group_preference") != group_preference:
            await run_supabase(
                lambda: supabase.from_("trips")
                .update({"group_preference": group_preference})
                .eq("id", body.trip_id)
                .execute()
            )

        # Resolve host display name
        host_resp = await run_supabase(lambda: supabase.from_("profiles").select("display_name").eq("id", sender_id).maybe_single().execute())
        host_name = (host_resp.data or {}).get("display_name") or sender_name

        # Build a self-contained trip snapshot so the invite card can render
        # without requiring the viewer to be a trip member.
        snapshot = {
            "trip_id": trip["id"],
            "title": trip.get("title") or "",
            "destination": trip.get("destination") or "",
            "start_date": str(trip.get("start_date") or ""),
            "end_date": str(trip.get("end_date") or ""),
            "travelers": trip.get("travelers") or 1,
            "budget_minor": trip.get("budget_minor") or 0,
            "currency": trip.get("currency") or "USD",
            "owner_id": sender_id,
            "owner_name": host_name,
            "group_preference": group_preference,
            "custom_message": body.content or "",
        }
        payload["trip_id"] = body.trip_id
        snapshot_json = json.dumps(snapshot)
        payload["content"] = snapshot_json
        payload["body"] = snapshot_json

        # Persist a dedicated, queryable invite row (best-effort). If the
        # ``community_trip_invites`` table is not present yet, the message is
        # still stored above and ``GET /community/invites`` falls back to it.
        try:
            await run_supabase(
                lambda: supabase.from_("community_trip_invites")
                .upsert(
                    {
                        "trip_id": trip["id"],
                        "owner_id": sender_id,
                        "owner_name": host_name,
                        "title": snapshot["title"],
                        "destination": snapshot["destination"],
                        "start_date": snapshot["start_date"],
                        "end_date": snapshot["end_date"],
                        "travelers": snapshot["travelers"],
                        "budget_minor": snapshot["budget_minor"],
                        "currency": snapshot["currency"],
                        "group_preference": group_preference,
                        "custom_message": snapshot["custom_message"],
                    },
                    on_conflict="trip_id",
                )
                .execute()
            )
        except Exception:  # noqa: BLE001 - table may not exist yet
            logger.warning("community_trip_invites upsert skipped", exc_info=True)

    # Insert with self-healing retries: PostgREST rejects columns that don't
    # exist in the live ``community_messages`` table (e.g. a schema that stores
    # ``sender_avatar`` but not ``sender_avatar_url``, or ``content`` but not
    # ``body``). Drop each offending column one at a time and retry so POST
    # never 500s on a column mismatch between the code and the live schema.
    max_attempts = len(payload) + 1
    attempts = 0
    resp = None
    while attempts < max_attempts:
        try:
            resp = await run_supabase(
                lambda: supabase.from_("community_messages").insert(payload).select().single().execute()
            )
            break
        except Exception as exc:  # noqa: BLE001 - surface a clean 500, never crash
            stripped = _strip_unknown_column(exc, payload)
            if stripped is None:
                logger.warning("community message insert failed: %s", exc, exc_info=True)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to post message",
                ) from exc
            dropped = [k for k in payload if k not in stripped]
            payload = stripped
            attempts += 1
            logger.warning(
                "dropped unknown column(s) %s from community_messages insert; retrying",
                dropped,
            )
    if resp is None:
        # Unreachable in practice (loop either breaks on success or raises),
        # but guarded defensively so mypy/readers see a defined ``resp``.
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to post message",
        )
    # ``.single()`` returns a SingleAPIResponse (raises on error, no ``.error``
    # attribute in current supabase-py) — guard defensively for both shapes.
    if getattr(resp, "error", None) or not resp.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to post message",
        )
    data = dict(resp.data or {})
    # The live table stores ``sender_avatar``; expose ``sender_avatar_url`` on
    # the response too so clients (and the response schema) always have a
    # usable avatar URL, populated from the traveler profile above.
    data.setdefault("sender_avatar_url", data.get("sender_avatar"))
    return CommunityMessageResponse(**data)


@router.get(
    "/invites",
    response_model=list[CommunityInviteResponse],
    summary="List real user-published community trip invites",
)
async def list_community_invites(
    user: dict[str, Any] = Depends(get_current_user),
    supabase=Depends(get_supabase_service_client_dep),
    limit: int = Query(default=100, ge=1, le=500),
) -> Any:
    """Return published trip invites, newest first.

    Reads the dedicated ``community_trip_invites`` table when available and
    transparently falls back to deriving invites from ``trip_invite`` community
    messages so real trips always surface.
    """
    rows: list[dict[str, Any]] = []
    try:
        resp = await run_supabase(
            lambda: supabase.from_("community_trip_invites")
            .select(
                "id, trip_id, owner_id, owner_name, title, destination, start_date, end_date, travelers, budget_minor, currency, group_preference, custom_message, created_at"
            )
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        rows = resp.data or []
    except Exception:  # noqa: BLE001 - table may not exist yet
        logger.warning("community_trip_invites read failed; falling back", exc_info=True)

    if rows:
        return [CommunityInviteResponse(**_normalize_invite(r)) for r in rows]

    # Fallback: derive from trip_invite community messages.
    msg_resp = await run_supabase(
        lambda: supabase.from_("community_messages")
        .select("id, sender_id, sender_name, content, trip_id, created_at")
        .eq("message_type", "trip_invite")
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
    )
    invites: list[CommunityInviteResponse] = []
    for m in msg_resp.data or []:
        try:
            snap = json.loads(m.get("content") or "{}")
        except (ValueError, TypeError):
            continue
        if not snap.get("trip_id"):
            continue
        invites.append(
            CommunityInviteResponse(
                id=str(m.get("id")),
                trip_id=str(snap.get("trip_id")),
                owner_id=str(snap.get("owner_id") or m.get("sender_id") or ""),
                owner_name=str(snap.get("owner_name") or m.get("sender_name") or ""),
                title=str(snap.get("title") or ""),
                destination=str(snap.get("destination") or ""),
                start_date=str(snap.get("start_date") or ""),
                end_date=str(snap.get("end_date") or ""),
                travelers=int(snap.get("travelers") or 1),
                budget_minor=int(snap.get("budget_minor") or 0),
                currency=str(snap.get("currency") or "INR"),
                group_preference=str(snap.get("group_preference") or "both"),
                custom_message=str(snap.get("custom_message") or ""),
                created_at=str(m.get("created_at") or ""),
            )
        )
    return invites


def _normalize_invite(row: dict[str, Any]) -> dict[str, Any]:
    """Coerce a raw Supabase row into the response shape (string timestamps)."""
    data = dict(row)
    for key in ("created_at", "updated_at"):
        if key in data and data[key] is not None:
            data[key] = str(data[key])
    data.setdefault("id", data.get("trip_id", ""))
    return data
