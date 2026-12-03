"""Activity vote routes: /api/v1/trips/{trip_id}/votes/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.vote import (
    VoteLeaderboardResponse,
    VoteRequest,
    VoteResponse,
    VoteSummaryResponse,
)
from app.services.vote_service import VoteService

router = APIRouter()


def _format_vote(v: Any) -> dict[str, Any]:
    return {
        "id": v.id,
        "trip_id": v.trip_id,
        "activity_id": v.activity_id,
        "user_id": v.user_id,
        "value": v.value,
        "created_at": v.created_at.isoformat() if v.created_at else "",
        "updated_at": v.updated_at.isoformat() if v.updated_at else "",
    }


@router.put(
    "/{trip_id}/activities/{activity_id}/votes",
    response_model=VoteResponse,
    summary="Cast or update a vote (+1 / -1). Toggle off on repeat.",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def vote_activity(
    trip_id: str,
    activity_id: str,
    body: VoteRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = VoteService(db)
    vote = await svc.vote(trip_id, activity_id, user.id, body.value)
    if vote is None:
        raise HTTPException(status_code=404, detail="Vote removed")
    await db.commit()
    return _format_vote(vote)


@router.delete(
    "/{trip_id}/activities/{activity_id}/votes",
    status_code=204,
    response_model=None,
    summary="Remove your vote",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def remove_vote(
    trip_id: str,
    activity_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = VoteService(db)
    await svc.delete_vote(trip_id, activity_id, user.id)
    await db.commit()
    return Response(status_code=204)


@router.get(
    "/{trip_id}/activities/{activity_id}/votes/summary",
    response_model=VoteSummaryResponse,
    summary="Get vote summary for an activity",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_activity_vote_summary(
    trip_id: str,
    activity_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = VoteService(db)
    summary = await svc.get_summary(activity_id, user.id)
    return summary


@router.get(
    "/{trip_id}/votes/summary",
    response_model=list[VoteSummaryResponse],
    summary="Get vote summaries for all activities in a trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_trip_vote_summaries(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = VoteService(db)
    return await svc.get_trip_votes(trip_id, user.id)


@router.get(
    "/{trip_id}/votes/leaderboard",
    response_model=VoteLeaderboardResponse,
    summary="Get activity leaderboard by net score",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_vote_leaderboard(
    trip_id: str,
    limit: int = Query(default=10, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = VoteService(db)
    items = await svc.get_leaderboard(trip_id, limit=limit)
    return {"trip_id": trip_id, "items": items}