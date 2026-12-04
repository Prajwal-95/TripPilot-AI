"""Group Polls & Activity Voting routes.

Mounted under ``/api/v1/trips`` so the effective paths are::

    GET   /api/v1/trips/{trip_id}/group-polls
    POST  /api/v1/trips/{trip_id}/group-polls
    POST  /api/v1/trips/{trip_id}/group-polls/{poll_id}/vote
    PATCH /api/v1/trips/{trip_id}/group-polls/{poll_id}/close
    GET   /api/v1/trips/{trip_id}/activity-votes
    POST  /api/v1/trips/{trip_id}/activities/{activity_id}/vote

Every route is gated by ``require_role("member")`` (non-members → 404, viewers →
403).  This is intentionally separate from the legacy ``/polls`` and
``/activities/{id}/votes`` subsystems.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, get_supabase_service_client_dep, require_role
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.core.logging import get_logger
from app.core.supabase import run_supabase
from app.models.users import User
from app.schemas.group_poll import (
    ActivityVoteRequest,
    PollCreateRequest,
    PollVoteRequest,
)
from app.services.group_poll_service import GroupPollService

logger = get_logger(__name__)

router = APIRouter()


async def _display_name(db: AsyncSession, user_id: str) -> str:
    row = (
        await db.execute(
            select(User.display_name, User.email).where(User.id == user_id)
        )
    ).first()
    if row is None:
        return user_id
    return row[0] or (row[1].split("@")[0] if row[1] else user_id)


@router.get(
    "/{trip_id}/group-polls",
    response_model=list[dict[str, Any]],
    summary="List group polls with live tallies (members only)",
)
async def list_polls(
    trip_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = GroupPollService(db)
    return await svc.list_polls(trip_id, member["user_id"])


@router.post(
    "/{trip_id}/group-polls",
    response_model=dict[str, Any],
    status_code=201,
    summary="Create a group poll (members only)",
)
async def create_poll(
    trip_id: str,
    body: PollCreateRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
    supabase=Depends(get_supabase_service_client_dep),
) -> Any:
    svc = GroupPollService(db)
    creator_id = member["user_id"]
    creator_name = await _display_name(db, creator_id)

    poll = await svc.create_poll(
        trip_id,
        creator_id=creator_id,
        creator_name=creator_name,
        question=body.question,
        options=body.options,
        allow_multiple=body.allow_multiple,
    )
    await db.commit()

    # Best-effort: announce the poll inside the private group chat.
    try:
        await run_supabase(
            lambda: supabase.from_("trip_group_messages").insert(
                {
                    "trip_id": trip_id,
                    "sender_id": creator_id,
                    "sender_name": creator_name,
                    "content": f"📊 New poll: {body.question}",
                }
            ).execute()
        )
    except Exception:  # pragma: no cover - announcement is non-critical
        logger.warning("poll announcement failed trip_id=%s", trip_id)

    return await svc.serialize_poll(poll, creator_id)


@router.post(
    "/{trip_id}/group-polls/{poll_id}/vote",
    response_model=dict[str, Any],
    summary="Cast or toggle a vote on a poll (members only)",
)
async def vote(
    trip_id: str,
    poll_id: str,
    body: PollVoteRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = GroupPollService(db)
    user_id = member["user_id"]
    user_name = await _display_name(db, user_id)
    result = await svc.cast_vote(
        poll_id=poll_id,
        option_id=body.option_id,
        user_id=user_id,
        user_name=user_name,
    )
    await db.commit()
    return result


@router.patch(
    "/{trip_id}/group-polls/{poll_id}/close",
    response_model=dict[str, Any],
    summary="Close/finalize a poll (creator or owner only)",
)
async def close_poll(
    trip_id: str,
    poll_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = GroupPollService(db)
    result = await svc.close_poll(
        poll_id=poll_id,
        user_id=member["user_id"],
        role=member.get("role") or "",
    )
    await db.commit()
    return result


@router.get(
    "/{trip_id}/activity-votes",
    response_model=list[dict[str, Any]],
    summary="Per-activity up/down tallies (members only)",
)
async def activity_votes(
    trip_id: str,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = GroupPollService(db)
    return await svc.list_activity_votes(trip_id, member["user_id"])


@router.post(
    "/{trip_id}/activities/{activity_id}/vote",
    response_model=dict[str, Any],
    summary="Set or clear an activity vote (+1 / -1 / 0)",
)
async def vote_activity(
    trip_id: str,
    activity_id: str,
    body: ActivityVoteRequest,
    member: CurrentUser = Depends(require_role("member")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = GroupPollService(db)
    activity_trip = await svc.activity_trip_id(activity_id)
    if activity_trip != trip_id:
        raise NotFoundError("Activity not found in this trip")
    result = await svc.set_activity_vote(
        trip_id=trip_id,
        activity_id=activity_id,
        user_id=member["user_id"],
        vote=body.vote,
    )
    await db.commit()
    return result