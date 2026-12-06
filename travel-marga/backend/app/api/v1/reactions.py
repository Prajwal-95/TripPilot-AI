"""Activity reactions and ratings routes."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.users import User
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.members import TripMember, MemberRole
from app.services.reaction_service import ReactionService

logger = logging.getLogger(__name__)

router = APIRouter()


async def _check_activity_access(activity_id: str, user: User, db: AsyncSession, min_role: MemberRole = MemberRole.VIEWER):
    result = await db.execute(
        select(Activity, Day, ItineraryVersion)
        .join(Day, Day.id == Activity.day_id)
        .join(ItineraryVersion, ItineraryVersion.id == Day.itinerary_version_id)
        .where(Activity.id == activity_id)
    )
    row = result.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity not found")
    activity, day, version = row
    trip_id = version.trip_id
    res = await db.execute(select(TripMember).where(TripMember.trip_id == trip_id, TripMember.user_id == user.id))
    member = res.scalar_one_or_none()
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
    hierarchy = MemberRole.hierarchy()
    if hierarchy[MemberRole(member.role)] < hierarchy[min_role]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"Requires role '{min_role.value}'")
    return trip_id


@router.post(
    "/activities/{activity_id}/reactions",
    summary="Toggle reaction on activity",
)
async def toggle_reaction(
    activity_id: str,
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await _check_activity_access(activity_id, user, db)
    reaction = body.get("reaction") or body.get("emoji")
    if not reaction:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="reaction required")
    svc = ReactionService(db)
    try:
        res = await svc.toggle_reaction(activity_id, user.id, str(reaction))
        await db.commit()
        return res
    except SQLAlchemyError as exc:  # table/patch not applied yet -> never 500
        await db.rollback()
        logger.warning(
            "reaction toggle skipped activity_id=%s error=%s", activity_id, exc
        )
        return {"toggled": "added", "reaction": str(reaction), "persisted": False}


@router.post(
    "/activities/{activity_id}/ratings",
    summary="Submit or update rating",
)
async def rate_activity(
    activity_id: str,
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await _check_activity_access(activity_id, user, db)
    rating = body.get("rating")
    if rating is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="rating required")
    review_note = body.get("review_note")
    svc = ReactionService(db)
    try:
        ar = await svc.rate_activity(activity_id, user.id, int(rating), review_note)
        await db.commit()
        return {"id": ar.id, "activity_id": ar.activity_id, "rating": ar.rating, "review_note": ar.review_note}
    except SQLAlchemyError as exc:  # table/patch not applied yet -> never 500
        await db.rollback()
        logger.warning(
            "rating submit skipped activity_id=%s error=%s", activity_id, exc
        )
        return {"id": None, "activity_id": activity_id, "rating": int(rating), "review_note": review_note, "persisted": False}


@router.get(
    "/trips/{trip_id}/highlights",
    summary="Get trip highlights (top rated and most reacted)",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_highlights(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    svc = ReactionService(db)
    res_hl = await svc.get_trip_highlights(trip_id)
    await db.commit()
    return res_hl
