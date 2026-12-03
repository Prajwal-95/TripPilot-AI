"""Trip service: create, read, update, soft-delete, list."""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.itinerary_versions import ItineraryVersion, ItineraryVersionSource
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip


class TripService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create(self, owner_id: str, payload: dict[str, Any]) -> Trip:
        trip = Trip(owner_id=owner_id, **payload)
        self.session.add(trip)
        await self.session.flush()
        await self.session.refresh(trip)
        # Every trip starts with a manual itinerary version (v1, current).
        self.session.add(
            ItineraryVersion(
                trip_id=trip.id,
                version_number=1,
                source=ItineraryVersionSource.MANUAL,
                is_current=True,
                generation_meta={},
            )
        )
        await self.session.flush()
        return trip

    async def get(self, trip_id: str) -> Trip:
        trip = await self.session.get(Trip, trip_id)
        if not trip or trip.is_deleted:
            raise NotFoundError("Trip not found")
        return trip

    async def update(self, trip: Trip, payload: dict[str, Any]) -> Trip:
        for k, v in payload.items():
            if v is not None:
                setattr(trip, k, v)
        trip.updated_at = datetime.now(UTC)
        await self.session.flush()
        await self.session.refresh(trip)
        return trip

    async def soft_delete(self, trip: Trip) -> None:
        trip.deleted_at = datetime.now(UTC)
        await self.session.flush()

    async def list(
        self,
        user_id: str,
        *,
        status_filter: str | None = None,
        page: int = 1,
        per_page: int = 50,
        sort_by: str = "created_at",
    ) -> tuple[list[Trip], int]:
        """List trips where user is an active member, with filters and pagination.

        Returns (trips, total_count).
        """
        base = (
            select(Trip)
            .join(TripMember, TripMember.trip_id == Trip.id)
            .where(TripMember.user_id == user_id, Trip.deleted_at.is_(None))
        )

        # Status filter relative to today
        today = date.today()
        if status_filter == "upcoming":
            base = base.where(Trip.start_date > today)
        elif status_filter == "ongoing":
            base = base.where(Trip.start_date <= today, Trip.end_date >= today)
        elif status_filter == "past":
            base = base.where(Trip.end_date < today)

        # Count before pagination
        count_stmt = select(func.count()).select_from(base.subquery())
        total = int((await self.session.execute(count_stmt)).scalar() or 0)

        # Sort
        sort_map = {
            "created_at": Trip.created_at,
            "start_date": Trip.start_date,
            "title": Trip.title,
        }
        sort_col = sort_map.get(sort_by, Trip.created_at)
        base = base.order_by(sort_col.desc())

        # Pagination
        offset = (page - 1) * per_page
        base = base.offset(offset).limit(per_page)

        result = await self.session.execute(base)
        trips = list(result.scalars().all())
        return trips, total

    async def get_member_count(self, trip_id: str) -> int:
        result = await self.session.execute(
            select(func.count(TripMember.id)).where(TripMember.trip_id == trip_id)
        )
        return int(result.scalar() or 0)

    async def get_caller_role(self, trip_id: str, user_id: str) -> MemberRole | None:
        result = await self.session.execute(
            select(TripMember.role).where(
                TripMember.trip_id == trip_id,
                TripMember.user_id == user_id,
            )
        )
        role = result.scalar_one_or_none()
        if role is None:
            return None
        return MemberRole(role) if not isinstance(role, MemberRole) else role
