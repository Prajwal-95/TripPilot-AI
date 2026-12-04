"""Community chat routes."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.deps import get_current_user, get_supabase_service_client_dep
from app.core.logging import get_logger
from app.core.supabase import run_supabase
from app.schemas.community import (
    CommunityMessageCreateRequest,
    CommunityMessageResponse,
)

logger = get_logger(__name__)

router = APIRouter(prefix="/community", tags=["community"])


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
    """Fetch the most recent community messages, newest first."""
    resp = await run_supabase(lambda: supabase.from_("community_messages").select(
        "id, sender_id, sender_name, sender_avatar, message_type, content, trip_id, created_at, updated_at"
    ).order("created_at", desc=True).limit(limit).execute())

    rows = resp.data or []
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
    """
    sender_id = user["id"]
    sender_name = user.get("display_name") or user.get("email") or "User"
    sender_avatar = user.get("avatar_url")

    payload: dict[str, Any] = {
        "sender_id": sender_id,
        "sender_name": sender_name,
        "sender_avatar": sender_avatar,
        "message_type": body.message_type,
        "content": body.content,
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
        payload["content"] = json.dumps(snapshot)

    resp = await run_supabase(lambda: supabase.from_("community_messages").insert(payload).select().single().execute())
    if resp.error or not resp.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to post message",
        )
    return CommunityMessageResponse(**resp.data)
