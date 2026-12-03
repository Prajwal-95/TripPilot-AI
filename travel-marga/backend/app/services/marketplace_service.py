"""Community marketplace and itinerary forking service (Suite 4)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion, ItineraryVersionSource
from app.models.trips import Trip


class MarketplaceService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_public_itineraries(self, tag: str | None = None) -> list[Trip]:
        stmt = select(Trip).where(Trip.is_public.is_(True), Trip.deleted_at.is_(None))
        result = await self.session.execute(stmt)
        trips = list(result.scalars().all())
        if tag:
            trips = [t for t in trips if tag in (t.tags or [])]
        return trips

    async def fork_trip(self, trip_id: str, new_owner_id: str, new_title: str | None = None) -> Trip:
        original = await self.session.get(Trip, trip_id)
        if original is None or original.is_deleted or not original.is_public:
            raise NotFoundError("Public trip not found")

        # Increment fork count
        original.fork_count += 1

        forked = Trip(
            owner_id=new_owner_id,
            title=new_title or f"Copy of {original.title}",
            destination=original.destination,
            start_date=original.start_date,
            end_date=original.end_date,
            travelers=original.travelers,
            budget_minor=original.budget_minor,
            currency=original.currency,
            preferences=original.preferences,
            tags=original.tags,
            is_public=False,
            forked_from_id=original.id,
        )
        self.session.add(forked)
        await self.session.flush()

        # Create the first itinerary version for the forked trip
        it_ver = ItineraryVersion(
            trip_id=forked.id,
            version_number=1,
            source=ItineraryVersionSource.MANUAL,
            generation_meta={},
        )
        self.session.add(it_ver)
        await self.session.flush()

        # Find the original trip's itinerary version to copy days from
        original_version_result = await self.session.execute(
            select(ItineraryVersion).where(
                ItineraryVersion.trip_id == original.id,
            )
        )
        original_version = original_version_result.scalars().first()
        if original_version is None:
            # No days to copy from original trip
            await self.session.flush()
            await self.session.refresh(forked)
            return forked

        # Copy days and activities
        days_result = await self.session.execute(
            select(Day).where(Day.itinerary_version_id == original_version.id)
        )
        original_days = list(days_result.scalars().all())

        for d in original_days:
            new_day = Day(
                itinerary_version_id=it_ver.id,
                day_index=d.day_index,
                date=d.date,
                theme=d.theme,
            )
            self.session.add(new_day)
            await self.session.flush()

            acts_result = await self.session.execute(select(Activity).where(Activity.day_id == d.id))
            for a in acts_result.scalars().all():
                new_act = Activity(
                    day_id=new_day.id,
                    name=a.name,
                    category=a.category,
                    start_time=a.start_time,
                    duration_min=a.duration_min,
                    estimated_cost_minor=a.estimated_cost_minor,
                    location_name=a.location_name,
                    notes=a.notes,
                )
                self.session.add(new_act)

        await self.session.flush()
        await self.session.refresh(forked)
        return forked