"""Member repository."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.members import TripMember


class MemberRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create(self, member: TripMember) -> TripMember:
        self.session.add(member)
        await self.session.flush()
        await self.session.refresh(member)
        return member

    async def get_by_id(self, member_id: str) -> TripMember | None:
        return await self.session.get(TripMember, member_id)

    async def get(self, trip_id: str, user_id: str) -> TripMember | None:
        result = await self.session.execute(
            select(TripMember).where(
                TripMember.trip_id == trip_id,
                TripMember.user_id == user_id,
            )
        )
        return result.scalar_one_or_none()

    async def list_by_trip(self, trip_id: str) -> list[TripMember]:
        result = await self.session.execute(select(TripMember).where(TripMember.trip_id == trip_id))
        return list(result.scalars().all())

    async def delete(self, member: TripMember) -> None:
        await self.session.delete(member)
        await self.session.flush()
