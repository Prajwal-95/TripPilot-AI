"""Gamification poll & decision wheel endpoints (Suite 6)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.poll import PollCreate, PollVote
from app.services.poll_service import PollService

router = APIRouter()


@router.get(
    "/{trip_id}/polls",
    response_model=list[dict[str, Any]],
    summary="List live group polls for a trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_polls(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = PollService(db)
    return await svc.list_polls(trip_id)


@router.post(
    "/{trip_id}/polls",
    response_model=dict[str, Any],
    summary="Create a live group poll (VIEWER+)",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def create_poll(
    trip_id: str,
    body: PollCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    svc = PollService(db)
    poll = await svc.create_poll(
        trip_id=trip_id,
        creator_id=user.id,
        question=body.question,
        options=body.options,
    )
    await db.commit()
    return {"id": poll.id, "trip_id": poll.trip_id, "question": poll.question}


@router.post(
    "/{trip_id}/polls/{poll_id}/vote",
    response_model=dict[str, Any],
    summary="Cast a vote on a poll option (VIEWER+)",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def vote(
    trip_id: str,
    poll_id: str,
    body: PollVote,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = PollService(db)
    option = await svc.vote(poll_id, body.option_id, user.id)
    await db.commit()
    return {
        "poll_id": poll_id,
        "option_id": option.id,
        "text": option.text,
        "vote_count": option.vote_count,
    }
