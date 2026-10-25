"""Trip repository."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.trips import Trip


class TripRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create(self, trip: Trip) -> Trip:
        self.session.add(trip)
        await self.session.flush()
        await self.session.refresh(trip)
        return trip

    async def get_by_id(self, trip_id: str) -> Trip | None:
        return await self.session.get(Trip, trip_id)

    async def list_by_owner(self, owner_id: str) -> list[Trip]:
        stmt = select(Trip).where(Trip.owner_id == owner_id, Trip.deleted_at.is_(None))
        return list((await self.session.execute(stmt)).scalars().all())
