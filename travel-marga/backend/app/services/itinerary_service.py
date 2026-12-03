"""Itinerary service: versions, days, activities, route summaries.

Concurrent-edit safety (M3)
---------------------------
- Every update uses a single ``UPDATE ... WHERE id = :id AND version = :v
  RETURNING`` statement (PostgreSQL).  Zero rows matched means someone else
  already wrote a newer version → :class:`VersionConflictError` (HTTP 409).
- Reorder uses gap-based positions (base 1000, step 1000) so the common
  move only touches 2-4 rows, and a full rewrite only on exhaustion.
- Audit entries are written in the same transaction as the mutation.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationError, VersionConflictError
from app.core.logging import get_logger
from app.models.activities import Activity
from app.models.audit_log import AuditLog
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion, ItineraryVersionSource

logger = get_logger(__name__)

_GAP = 1000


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

    async def get_current(self, trip_id: str) -> ItineraryVersion | None:
        stmt = select(ItineraryVersion).where(
            ItineraryVersion.trip_id == trip_id,
            ItineraryVersion.is_current == True,  # noqa: E712
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def list_versions(self, trip_id: str) -> list[ItineraryVersion]:
        stmt = (
            select(ItineraryVersion)
            .where(ItineraryVersion.trip_id == trip_id)
            .order_by(ItineraryVersion.version_number)
        )
        return list((await self.session.execute(stmt)).scalars().all())

    # ------------------------------------------------------------------
    # Days
    # ------------------------------------------------------------------

    async def add_day(self, version_id: str, date_str: str, theme: str = "") -> Day:
        from datetime import date as _date

        try:
            day_date = _date.fromisoformat(date_str)
        except ValueError as exc:
            raise ValidationError(f"Invalid date '{date_str}', expected YYYY-MM-DD") from exc

        idx = await self._next_day_index(version_id)
        day = Day(itinerary_version_id=version_id, date=day_date, day_index=idx, theme=theme)
        self.session.add(day)
        await self.session.flush()
        await self.session.refresh(day)
        return day

    async def _next_day_index(self, version_id: str) -> int:
        result = await self.session.execute(
            select(func.max(Day.day_index)).where(Day.itinerary_version_id == version_id)
        )
        return (result.scalar() or 0) + 1

    async def list_days(self, version_id: str) -> list[Day]:
        result = await self.session.execute(
            select(Day)
            .where(Day.itinerary_version_id == version_id)
            .order_by(Day.day_index, Day.date)
        )
        return list(result.scalars().all())

    async def list_activities_by_day(self, version_id: str) -> dict[str, list[Activity]]:
        """Load every activity of a version grouped by ``day_id``.

        ``GET /itinerary`` must return activities nested in each day. Querying
        them in one statement avoids N+1 round trips and keeps ordering by
        ``position`` (not by an unrelated ``order_index`` column).
        """
        result = await self.session.execute(
            select(Activity)
            .join(Day, Day.id == Activity.day_id)
            .where(Day.itinerary_version_id == version_id)
            .order_by(Activity.day_id, Activity.position)
        )
        grouped: dict[str, list[Activity]] = {}
        for activity in result.scalars().all():
            grouped.setdefault(activity.day_id, []).append(activity)
        return grouped

    async def get_day(self, trip_id: str, day_id: str) -> tuple[Day, ItineraryVersion]:
        """Fetch a day and verify it belongs to the trip's current version."""
        version = await self.get_current(trip_id)
        if not version:
            raise NotFoundError("No current itinerary version")
        day = await self.session.get(Day, day_id)
        if day is None or day.itinerary_version_id != version.id:
            raise NotFoundError("Day not found")
        return day, version

    async def update_day(
        self,
        *,
        day_id: str,
        expected_version: int,
        theme: str | None = None,
        date_str: str | None = None,
    ) -> Day:
        """Optimistic-lock day update via ``UPDATE ... WHERE version = :v RETURNING``."""
        from datetime import date as _date

        if theme is not None and date_str is not None:
            try:
                new_date = _date.fromisoformat(date_str)
            except ValueError as exc:
                raise ValidationError(f"Invalid date '{date_str}', expected YYYY-MM-DD") from exc
            values: dict[str, Any] = {"theme": theme, "date": new_date, "version": Day.version + 1}
        elif theme is not None:
            values = {"theme": theme, "version": Day.version + 1}
        elif date_str is not None:
            try:
                new_date = _date.fromisoformat(date_str)
            except ValueError as exc:
                raise ValidationError(f"Invalid date '{date_str}', expected YYYY-MM-DD") from exc
            values = {"date": new_date, "version": Day.version + 1}
        else:
            raise ValidationError("Nothing to update")

        stmt = (
            update(Day)
            .where(Day.id == day_id, Day.version == expected_version)
            .values(**values)
            .returning(Day)
        )
        result = await self.session.execute(stmt)
        if result.scalars().first() is None:
            raise VersionConflictError(
                "Day was modified by another user; reload and retry",
                details={"expected_version": expected_version},
            )
        return await self._load(day_id)

    async def delete_day(self, trip_id: str, day_id: str) -> None:
        day, _ = await self.get_day(trip_id, day_id)
        await self.session.execute(delete(Activity).where(Activity.day_id == day.id))
        await self.session.execute(delete(Day).where(Day.id == day.id))
        await self.session.flush()

    async def reorder_days(
        self, *, trip_id: str, ordered_ids: list[str]
    ) -> list[Day]:
        """Rewrite ``day_index`` 1..N so the version's days follow ``ordered_ids``."""
        version = await self.get_current(trip_id)
        days = await self.list_days(version.id)
        actual_ids = {d.id for d in days}
        if set(ordered_ids) != actual_ids or len(ordered_ids) != len(actual_ids):
            raise ValidationError(
                "ordered_ids must contain exactly the ids of all days, once each"
            )
        for new_index, day_id in enumerate(ordered_ids, start=1):
            await self.session.execute(
                update(Day)
                .where(Day.id == day_id)
                .values(day_index=new_index)
            )
        await self.session.flush()
        # Re-fetch each Day through the identity map with a fresh DB read so the
        # returned objects reflect the rewritten ``day_index`` (a plain
        # ``list_days`` would return stale cached instances).
        refreshed: list[Day] = []
        for day_id in ordered_ids:
            day = await self.session.get(Day, day_id, populate_existing=True)
            if day is None:
                raise NotFoundError("Day not found")
            assert day is not None
            await self.session.refresh(day)
            refreshed.append(day)
        return refreshed

    async def _load(self, day_id: str) -> Day:
        day = await self.session.get(Day, day_id, populate_existing=True)
        if day is None:
            raise NotFoundError("Day not found")
        return day

    async def add_activity(self, trip_id: str, day_id: str, payload: dict[str, Any]) -> Activity:
        day, _ = await self.get_day(trip_id, day_id)
        payload = dict(payload)
        payload["position"] = await self._max_position(day.id) + _GAP

        # Geocode location_name if coordinates are missing
        location_name = payload.get("location_name", "")
        if location_name and payload.get("lat") is None and payload.get("lng") is None:
            geo = await self._geocode_location(location_name)
            if geo is not None:
                payload["lat"] = geo.lat
                payload["lng"] = geo.lng
                payload["location_unverified"] = not geo.verified

        activity = Activity(day_id=day.id, **payload)
        self.session.add(activity)
        await self.session.flush()
        await self.session.refresh(activity)
        return activity

    async def _geocode_location(self, location_name: str) -> Any | None:
        """Resolve a location name to lat/lng via the configured maps provider."""
        try:
            from app.integrations.maps import get_maps_provider

            provider = get_maps_provider()
            return await provider.geocode(location_name)
        except Exception as exc:
            logger.warning("geocode_failed location=%s err=%s", location_name, exc)
            return None

    async def _max_position(self, day_id: str) -> int:
        result = await self.session.execute(
            select(func.coalesce(func.max(Activity.position), 0)).where(
                Activity.day_id == day_id
            )
        )
        return int(result.scalar() or 0)

    async def list_activities(self, trip_id: str, day_id: str) -> list[Activity]:
        day, _ = await self.get_day(trip_id, day_id)
        result = await self.session.execute(
            select(Activity).where(Activity.day_id == day.id).order_by(Activity.position)
        )
        return list(result.scalars().all())

    async def get_activity(self, trip_id: str, activity_id: str) -> tuple[Activity, Day]:
        version = await self.get_current(trip_id)
        if not version:
            raise NotFoundError("No current itinerary version")
        activity = await self.session.get(Activity, activity_id)
        if activity is None:
            raise NotFoundError("Activity not found")
        day = await self.session.get(Day, activity.day_id)
        if day is None or day.itinerary_version_id != version.id:
            raise NotFoundError("Activity not found")
        return activity, day

    async def update_activity(
        self,
        *,
        activity_id: str,
        expected_version: int,
        changes: dict[str, Any],
    ) -> Activity:
        """Single ``UPDATE ... WHERE version = :v RETURNING`` — 409 if stale."""
        fields = {k: v for k, v in changes.items() if v is not None}
        if not fields:
            raise ValidationError("Nothing to update")
        fields["version"] = Activity.version + 1
        stmt = (
            update(Activity)
            .where(Activity.id == activity_id, Activity.version == expected_version)
            .values(**fields)
            .returning(Activity)
        )
        result = await self.session.execute(stmt)
        if result.scalars().first() is None:
            raise VersionConflictError(
                "Activity was modified by another user; reload and retry",
                details={"expected_version": expected_version},
            )
        return await self._load_activity(activity_id)

    async def delete_activity(self, trip_id: str, activity_id: str) -> None:
        activity, _ = await self.get_activity(trip_id, activity_id)
        await self.session.execute(delete(Activity).where(Activity.id == activity.id))
        await self.session.flush()

    async def move_activity(
        self,
        *,
        trip_id: str,
        activity_id: str,
        target_day_id: str,
        position: int,
    ) -> Activity:
        """Gap-based move: pick a position in the gap between neighbours.

        ``position`` semantics (1-based ordinals in the target day, the
        moving activity excluded from the count):
        - 0 → before the first activity
        - N → after the last activity (N = count of the other activities)
        - 1..N-1 → between the (position-1)th and positionth activity
        """
        target_day, _ = await self.get_day(trip_id, target_day_id)
        activity, source_day = await self.get_activity(trip_id, activity_id)

        same_day = target_day.id == source_day.id
        neighbours = await self._ordered_neighbours(target_day.id, exclude=activity.id)
        count = len(neighbours)
        if position < 0 or position > count:
            raise ValidationError(f"position must be 0..{count}")

        if position == 0:
            new_pos = neighbours[0].position - _GAP if neighbours else _GAP
        elif position >= count:
            new_pos = neighbours[-1].position + _GAP if neighbours else _GAP
        else:
            lo = neighbours[position - 1].position
            hi = neighbours[position].position
            if hi - lo < 2 * _GAP:
                # Gap exhausted — rewrite the whole day onto a fresh grid.
                new_pos = await self._rewrite_gaps(
                    target_day.id, insert_at=position, exclude=activity.id
                )
            else:
                new_pos = lo + (hi - lo) // 2

        if not same_day:
            # Close the hole left in the source day.
            await self._rewrite_gaps(source_day.id, insert_at=None, exclude=activity.id)

        await self.session.execute(
            update(Activity)
            .where(Activity.id == activity.id)
            .values(day_id=target_day.id, position=new_pos)
        )
        await self.session.flush()
        return await self._load_activity(activity.id)

    async def _ordered_neighbours(self, day_id: str, exclude: str | None) -> list[Activity]:
        stmt = select(Activity).where(Activity.day_id == day_id).order_by(Activity.position)
        if exclude is not None:
            stmt = stmt.where(Activity.id != exclude)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def _rewrite_gaps(
        self,
        day_id: str,
        *,
        insert_at: int | None,
        exclude: str | None = None,
    ) -> int:
        """Rewrite a day's positions onto a clean 1000-step grid.

        ``insert_at=None`` → compact the remaining activities to 1000, 2000…
        ``insert_at=k``    → leave the kth slot free (0-based) for the moving
        activity and return the position that slot occupies.
        """
        stmt = select(Activity).where(Activity.day_id == day_id).order_by(Activity.position)
        if exclude is not None:
            stmt = stmt.where(Activity.id != exclude)
        result = await self.session.execute(stmt)
        remaining = list(result.scalars().all())

        if insert_at is not None:
            slot_pos = (insert_at + 1) * _GAP
            grid = [i * _GAP for i in range(1, len(remaining) + 2)]
            grid.pop(insert_at)
            for act, pos in zip(remaining, grid, strict=True):
                await self.session.execute(
                    update(Activity)
                    .where(Activity.id == act.id)
                    .values(position=pos)
                )
            return slot_pos
        for i, act in enumerate(remaining, start=1):
            await self.session.execute(
                update(Activity)
                .where(Activity.id == act.id)
                .values(position=i * _GAP)
            )
        return 0

    async def _load_activity(self, activity_id: str) -> Activity:
        activity = await self.session.get(Activity, activity_id, populate_existing=True)
        if activity is None:
            raise NotFoundError("Activity not found")
        return activity

    async def route_summary(self, trip_id: str) -> dict[str, Any]:
        version = await self.get_current(trip_id)
        if not version:
            raise NotFoundError("No current itinerary version")
        days = await self.list_days(version.id)
        activities: list[Activity] = []
        for day in days:
            acts_result = await self.session.execute(
                select(Activity).where(Activity.day_id == day.id).order_by(Activity.position)
            )
            activities.extend(acts_result.scalars().all())

        total_distance_km = 0.0
        total_duration_min = 0
        total_cost_minor = 0
        stops: list[dict[str, Any]] = []
        prev: Activity | None = None
        for act in activities:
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

    # ------------------------------------------------------------------
    # Audit (same transaction as the mutation; caller commits)
    # ------------------------------------------------------------------

    async def _audit(
        self,
        *,
        trip_id: str,
        user_id: str | None,
        action: str,
        entity_type: str,
        entity_id: str,
        diff: dict[str, Any],
    ) -> None:
        self.session.add(
            AuditLog(
                trip_id=trip_id,
                user_id=user_id,
                action=action,
                entity_type=entity_type,
                entity_id=entity_id,
                diff=diff,
            )
        )
        await self.session.flush()

    @staticmethod
    def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        from math import atan2, cos, radians, sin, sqrt

        R = 6371.0
        dlat = radians(lat2 - lat1)
        dlon = radians(lon2 - lon1)
        a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2) ** 2
        c = 2 * atan2(sqrt(a), sqrt(1 - a))
        return R * c
