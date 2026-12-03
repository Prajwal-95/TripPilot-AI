"""Activity reactions and ratings service."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.activities import Activity
from app.models.activity_reaction import ActivityRating, ActivityReaction
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion


class ReactionService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def toggle_reaction(self, activity_id: str, user_id: str, reaction: str) -> dict[str, Any]:
        # Check if exists
        result = await self.session.execute(
            select(ActivityReaction).where(
                ActivityReaction.activity_id == activity_id,
                ActivityReaction.user_id == user_id,
                ActivityReaction.reaction == reaction,
            )
        )
        existing = result.scalar_one_or_none()
        if existing:
            await self.session.delete(existing)
            await self.session.flush()
            return {"toggled": "removed", "reaction": reaction}
        r = ActivityReaction(activity_id=activity_id, user_id=user_id, reaction=reaction)
        self.session.add(r)
        await self.session.flush()
        return {"toggled": "added", "reaction": reaction}

    async def rate_activity(self, activity_id: str, user_id: str, rating: int, review_note: str | None = None) -> ActivityRating:
        if rating < 1 or rating > 5:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Rating must be between 1 and 5")
        result = await self.session.execute(
            select(ActivityRating).where(
                ActivityRating.activity_id == activity_id,
                ActivityRating.user_id == user_id,
            )
        )
        existing = result.scalar_one_or_none()
        if existing:
            existing.rating = rating
            if review_note is not None:
                existing.review_note = review_note
            await self.session.flush()
            await self.session.refresh(existing)
            return existing
        ar = ActivityRating(activity_id=activity_id, user_id=user_id, rating=rating, review_note=review_note)
        self.session.add(ar)
        await self.session.flush()
        await self.session.refresh(ar)
        return ar

    async def get_trip_highlights(self, trip_id: str) -> dict[str, Any]:
        # Get all activities in trip
        result = await self.session.execute(
            select(Activity.id)
            .join(Day, Day.id == Activity.day_id)
            .join(ItineraryVersion, ItineraryVersion.id == Day.itinerary_version_id)
            .where(ItineraryVersion.trip_id == trip_id, ItineraryVersion.is_current.is_(True))
        )
        activity_ids = [r[0] for r in result.all()]
        if not activity_ids:
            return {"top_rated": [], "most_reacted": []}

        # Aggregate ratings
        rating_res = await self.session.execute(
            select(
                ActivityRating.activity_id,
                func.avg(ActivityRating.rating).label("avg_rating"),
                func.count(ActivityRating.id).label("count"),
            )
            .where(ActivityRating.activity_id.in_(activity_ids))
            .group_by(ActivityRating.activity_id)
        )
        ratings = {r.activity_id: {"avg": float(r.avg_rating), "count": r.count} for r in rating_res.all()}

        # Aggregate reactions
        react_res = await self.session.execute(
            select(ActivityReaction.activity_id, func.count(ActivityReaction.id).label("count"))
            .where(ActivityReaction.activity_id.in_(activity_ids))
            .group_by(ActivityReaction.activity_id)
        )
        reactions = {r.activity_id: r.count for r in react_res.all()}

        top_rated = sorted(ratings.items(), key=lambda x: (x[1]["avg"], x[1]["count"]), reverse=True)[:10]
        most_reacted = sorted(reactions.items(), key=lambda x: x[1], reverse=True)[:10]

        return {
            "top_rated": [{"activity_id": aid, **vals} for aid, vals in top_rated],
            "most_reacted": [{"activity_id": aid, "count": cnt} for aid, cnt in most_reacted],
        }
