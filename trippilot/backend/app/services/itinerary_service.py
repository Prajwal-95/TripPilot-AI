"""Itinerary service: versions, days, activities, route summaries."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion, ItineraryVersionSource


class ItineraryService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create_version(
        self,
        trip_id: str,
        source: ItineraryVersionSource = ItineraryVersionSource.MANUAL,
        generation_meta: dict[str, Any] | None = None,
    ) -> ItineraryVersion:
        stmt = select(ItineraryVersion).where(ItineraryVersion.trip_id == trip_id)
        existing = (await self.session.execute(stmt)).scalars().all()
        version_number = max([v.version_number for v in existing], default=0) + 1
        for v in existing:
            v.is_current = False
        version = ItineraryVersion(
            trip_id=trip_id,
            version_number=version_number,
            source=source,
            is_current=True,
            generation_meta=generation_meta or {},
        )
        self.session.add(version)
        await self.session.flush()
        await self.session.refresh(version)
        return version

    async def get_current(self, trip_id: str) -> ItineraryVersion:
        stmt = select(ItineraryVersion).where(
            ItineraryVersion.trip_id == trip_id,
            ItineraryVersion.is_current == True,  # noqa: E712
        )
        version = (await self.session.execute(stmt)).scalar_one_or_none()
        if not version:
            raise NotFoundError("No current itinerary version")
        return version

    async def list_versions(self, trip_id: str) -> list[ItineraryVersion]:
        stmt = (
            select(ItineraryVersion)
            .where(ItineraryVersion.trip_id == trip_id)
            .order_by(ItineraryVersion.version_number)
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def add_day(self, version_id: str, date: str, theme: str = "") -> Day:
        day = Day(itinerary_version_id=version_id, date=date, theme=theme)
        self.session.add(day)
        await self.session.flush()
        await self.session.refresh(day)
        return day

    async def add_activity(self, day_id: str, payload: dict[str, Any]) -> Activity:
        stmt = select(Activity).where(Activity.day_id == day_id)
        max_pos = 0
        for act in (await self.session.execute(stmt)).scalars().all():
            max_pos = max(max_pos, act.position)
        payload.setdefault("position", max_pos + 1)
        activity = Activity(day_id=day_id, **payload)
        self.session.add(activity)
        await self.session.flush()
        await self.session.refresh(activity)
        return activity

    async def update_activity(self, activity: Activity, payload: dict[str, Any]) -> Activity:
        for k, v in payload.items():
            if v is not None:
                setattr(activity, k, v)
        activity.updated_at = datetime.now(UTC)
        await self.session.flush()
        await self.session.refresh(activity)
        return activity

    async def move_activity(self, activity: Activity, day_id: str, position: int) -> Activity:
        activity.day_id = day_id
        activity.position = position
        activity.updated_at = datetime.now(UTC)
        await self.session.flush()
        await self.session.refresh(activity)
        return activity

    async def delete_activity(self, activity: Activity) -> None:
        await self.session.delete(activity)
        await self.session.flush()

    async def route_summary(self, trip_id: str) -> dict[str, Any]:
        version = await self.get_current(trip_id)
        days_result = await self.session.execute(
            select(Day).where(Day.itinerary_version_id == version.id)
        )
        days = list(days_result.scalars().all())
        activities: list[Activity] = []
        for day in days:
            acts_result = await self.session.execute(
                select(Activity).where(Activity.day_id == day.id)
            )
            activities.extend(acts_result.scalars().all())

        total_distance_km = 0.0
        total_duration_min = 0
        total_cost_minor = 0
        stops: list[dict[str, Any]] = []
        prev: Activity | None = None
        for act in sorted(activities, key=lambda a: (a.day_id, a.position)):
            total_duration_min += act.duration_min
            total_cost_minor += act.estimated_cost_minor
            stops.append(
                {
                    "id": act.id,
                    "name": act.name,
                    "location_name": act.location_name,
                    "lat": act.lat,
                    "lng": act.lng,
                }
            )
            if (
                prev
                and act.lat is not None
                and act.lng is not None
                and prev.lat is not None
                and prev.lng is not None
            ):
                total_distance_km += self._haversine(prev.lat, prev.lng, act.lat, act.lng)
            prev = act

        return {
            "total_distance_km": round(total_distance_km, 2),
            "total_duration_min": total_duration_min,
            "estimated_cost_minor": total_cost_minor,
            "stops": stops,
        }

    @staticmethod
    def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        from math import atan2, cos, radians, sin, sqrt

        R = 6371.0
        dlat = radians(lat2 - lat1)
        dlon = radians(lon2 - lon1)
        a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2) ** 2
        c = 2 * atan2(sqrt(a), sqrt(1 - a))
        return R * c
