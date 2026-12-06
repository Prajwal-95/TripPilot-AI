"""Private, members-only trip group chat routes.

Every trip has a private group chat room accessible only to the host (``owner``)
and accepted co-travelers (``trip_members`` with role ``owner``/``host``/
``editor``/``member``). Non-members have zero read/write access — enforced here
via ``require_role("member")`` and in Supabase by RLS policies on
``trip_group_messages``.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import CurrentUser, get_supabase_service_client_dep, require_role
from app.core.logging import get_logger
from app.core.supabase import run_supabase

logger = get_logger(__name__)

router = APIRouter()


class GroupChatMessageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=5000)


class GroupChatMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    sender_id: str
    sender_name: str
    sender_avatar: str | None = None
    content: str
    created_at: str


class GroupChatMemberOut(BaseModel):
    user_id: str
    role: str
    display_name: str = ""
    avatar_url: str | None = None


class GroupChatResponse(BaseModel):
    trip_id: str
    member_count: int
    members: list[GroupChatMemberOut]
    messages: list[GroupChatMessageOut]


async def _load_members(supabase: Any, trip_id: str) -> list[dict[str, Any]]:
    """Return the trip's members enriched with profile display info."""
    member_resp = await run_supabase(
        lambda: supabase.from_("trip_members")
        .select("user_id, role")
        .eq("trip_id", trip_id)
        .execute()
    )
    members = member_resp.data or []

    profile_resp = await run_supabase(
        lambda: supabase.from_("profiles").select("id, display_name, avatar_url").execute()
    )
    profiles = {p["id"]: p for p in (profile_resp.data or [])}

    enriched: list[dict[str, Any]] = []
    for m in members:
        prof = profiles.get(m["user_id"], {})
        enriched.append(
            {
                "user_id": m["user_id"],
                "role": m["role"],
                "display_name": prof.get("display_name") or "",
                "avatar_url": prof.get("avatar_url"),
            }
        )
    return enriched


@router.get(
    "/{trip_id}/chat",
    response_model=GroupChatResponse,
    summary="Read the private trip group chat (members only)",
)
async def get_group_chat(
    trip_id: str,
    member: CurrentUser = Depends(require_role("member")),
    supabase=Depends(get_supabase_service_client_dep),
) -> Any:
    """Return the group members and the chronological message history."""
    try:
        msg_resp = await run_supabase(
            lambda: supabase.from_("trip_group_messages")
            .select("id, trip_id, sender_id, sender_name, sender_avatar, content, created_at")
            .eq("trip_id", trip_id)
            .order("created_at", desc=False)
            .limit(500)
            .execute()
        )
        messages = msg_resp.data or []
    except Exception as exc:  # noqa: BLE001 - patch table absent / PostgREST error
        logger.warning("trip_group_messages lookup skipped trip_id=%s error=%s", trip_id, exc)
        messages = []
    try:
        members = await _load_members(supabase, trip_id)
    except Exception as exc:  # noqa: BLE001
        logger.warning("group chat member load skipped trip_id=%s error=%s", trip_id, exc)
        members = []
    return {
        "trip_id": trip_id,
        "member_count": len(members),
        "members": members,
        "messages": messages,
    }


@router.post(
    "/{trip_id}/chat",
    response_model=GroupChatMessageOut,
    status_code=201,
    summary="Post a message to the private trip group chat (members only)",
)
async def post_group_chat_message(
    trip_id: str,
    body: GroupChatMessageCreate,
    member: CurrentUser = Depends(require_role("member")),
    supabase=Depends(get_supabase_service_client_dep),
) -> Any:
    """Append a private message to the trip's group chat."""
    sender_id = member["user_id"]
    profile_resp = await run_supabase(
        lambda: supabase.from_("profiles")
        .select("display_name, avatar_url")
        .eq("id", sender_id)
        .maybe_single()
        .execute()
    )
    profile = profile_resp.data if profile_resp else {}
    sender_name = (profile or {}).get("display_name") or member.get("user_id") or "Traveler"
    sender_avatar = (profile or {}).get("avatar_url")

    payload = {
        "trip_id": trip_id,
        "sender_id": sender_id,
        "sender_name": sender_name,
        "sender_avatar": sender_avatar,
        "content": body.content,
    }
    resp = await run_supabase(
        lambda: supabase.from_("trip_group_messages").insert(payload).select().single().execute()
    )
    error = getattr(resp, "error", None)
    if error:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to post message",
        )
    data = getattr(resp, "data", None)
    if not data:
        # Some PostgREST stand-ins don't echo the inserted row; return the
        # payload with a synthetic id so the client still gets a message back.
        import uuid as _uuid

        data = {**payload, "id": str(_uuid.uuid4()), "created_at": ""}
    return data