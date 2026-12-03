"""Activity voting service (+1 / -1 toggle, summaries, leaderboard)."""

from __future__ import annotations

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.activities import Activity
from app.models.members import TripMember
from app.models.trips import Trip
from app.models.vote import Vote


class VoteService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def _ensure_member(self, trip_id: str, user_id: str) -> None:
        result = await self.session.execute(
            select(TripMember).where(
                TripMember.trip_id == trip_id,
                TripMember.user_id == user_id,
            )
        )
        if result.scalar_one_or_none() is None:
            from app.core.errors import NotFoundError

            raise NotFoundError("Trip not found")

    async def vote(self, trip_id: str, activity_id: str, user_id: str, value: int) -> Vote | None:
        await self._ensure_member(trip_id, user_id)
        result = await self.session.execute(
            select(Vote).where(
                Vote.activity_id == activity_id,
                Vote.user_id == user_id,
            )
        )
        existing = result.scalar_one_or_none()
        if existing is not None:
            if existing.value == value:
                await self.session.delete(existing)
                await self.session.flush()
                return None
            existing.value = value
            from datetime import UTC, datetime

            existing.updated_at = datetime.now(UTC)
            await self.session.flush()
            await self.session.refresh(existing)
            return existing
        vote = Vote(trip_id=trip_id, activity_id=activity_id, user_id=user_id, value=value)
        self.session.add(vote)
        await self.session.flush()
        await self.session.refresh(vote)
        return vote

    async def delete_vote(self, trip_id: str, activity_id: str, user_id: str) -> None:
        await self._ensure_member(trip_id, user_id)
        result = await self.session.execute(
            select(Vote).where(
                Vote.activity_id == activity_id,
                Vote.user_id == user_id,
            )
        )
        existing = result.scalar_one_or_none()
        if existing is None:
            return
        await self.session.delete(existing)
        await self.session.flush()

    async def get_summary(self, activity_id: str, user_id: str | None = None) -> dict:
        up = (
            select(func.count())
            .select_from(Vote)
            .where(Vote.activity_id == activity_id, Vote.value == 1)
        )
        down = (
            select(func.count())
            .select_from(Vote)
            .where(Vote.activity_id == activity_id, Vote.value == -1)
        )
        up_count = int((await self.session.execute(up)).scalar() or 0)
        down_count = int((await self.session.execute(down)).scalar() or 0)
        current = None
        if user_id is not None:
            r = await self.session.execute(
                select(Vote.value).where(
                    Vote.activity_id == activity_id,
                    Vote.user_id == user_id,
                )
            )
            current = r.scalar_one_or_none()
        return {
            "activity_id": activity_id,
            "upvotes": up_count,
            "downvotes": down_count,
            "net_score": up_count - down_count,
            "current_user_vote": current,
        }

    async def get_trip_votes(self, trip_id: str, user_id: str) -> list[dict]:
        await self._ensure_member(trip_id, user_id)
        result = await self.session.execute(
            select(Vote.activity_id, Vote.value, Vote.user_id).where(Vote.trip_id == trip_id)
        )
        rows = list(result.all())
        per_activity: dict[str, dict] = {}
        for act_id, val, uid in rows:
            if act_id not in per_activity:
                per_activity[act_id] = {"upvotes": 0, "downvotes": 0, "current_user_vote": None}
            if val == 1:
                per_activity[act_id]["upvotes"] += 1
            else:
                per_activity[act_id]["downvotes"] += 1
            if uid == user_id:
                per_activity[act_id]["current_user_vote"] = val
        out = []
        for act_id, data in per_activity.items():
            data["activity_id"] = act_id
            data["net_score"] = data["upvotes"] - data["downvotes"]
            out.append(data)
        return out

    async def get_leaderboard(self, trip_id: str, limit: int = 10) -> list[dict]:
        result = await self.session.execute(
            select(
                Vote.activity_id,
                func.sum(case((Vote.value == 1, 1), else_=0)).label("up"),
                func.sum(case((Vote.value == -1, 1), else_=0)).label("down"),
            )
            .where(Vote.trip_id == trip_id)
            .group_by(Vote.activity_id)
            .order_by((func.sum(Vote.value)).desc())
            .limit(limit)
        )
        rows = list(result.all())
        activity_ids = [r[0] for r in rows]
        acts = (
            await self.session.execute(select(Activity).where(Activity.id.in_(activity_ids)))
        ).scalars().all()
        act_map = {a.id: a for a in acts}
        out = []
        for act_id, up, down in rows:
            a = act_map.get(act_id)
            out.append(
                {
                    "activity_id": act_id,
                    "name": a.name if a else "",
                    "net_score": int((up or 0) - (down or 0)),
                    "upvotes": int(up or 0),
                    "downvotes": int(down or 0),
                }
            )
        return out