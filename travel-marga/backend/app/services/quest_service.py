"""Gamification quest service (Suite 6)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.quests import TripQuest


class QuestService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_quests(self, trip_id: str) -> list[TripQuest]:
        result = await self.session.execute(select(TripQuest).where(TripQuest.trip_id == trip_id))
        return list(result.scalars().all())

    async def create_quest(self, trip_id: str, data: dict[str, Any]) -> TripQuest:
        quest = TripQuest(
            trip_id=trip_id,
            title=data["title"],
            description=data.get("description"),
            points=data.get("points", 10),
        )
        self.session.add(quest)
        await self.session.flush()
        await self.session.refresh(quest)
        return quest

    async def complete_quest(self, quest_id: str, user_id: str, photo_id: str | None = None) -> TripQuest:
        quest = await self.session.get(TripQuest, quest_id)
        if quest is None:
            raise NotFoundError("Quest not found")
        quest.completed_by = user_id
        quest.completed_at = datetime.now(timezone.utc)
        if photo_id:
            quest.verification_photo_id = photo_id
        await self.session.flush()
        await self.session.refresh(quest)
        return quest