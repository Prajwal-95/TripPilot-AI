"""Trip service: create, read, update, soft-delete."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.itinerary_versions import ItineraryVersion, ItineraryVersionSource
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
