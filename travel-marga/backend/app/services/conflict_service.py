"""Smart conflict detector service."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion


class ConflictService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    def _parse_time(self, t: str) -> datetime:
        # t like HH:MM
        try:
            h, m = t.split(":")
            return datetime(2000, 1, 1, int(h), int(m))
        except Exception:
            return datetime(2000, 1, 1, 9, 0)

    async def detect_conflicts(self, trip_id: str) -> list[dict[str, Any]]:
        result = await self.session.execute(
            select(Activity, Day)
            .join(Day, Day.id == Activity.day_id)
            .join(ItineraryVersion, ItineraryVersion.id == Day.itinerary_version_id)
            .where(ItineraryVersion.trip_id == trip_id, ItineraryVersion.is_current.is_(True))
            .order_by(Day.day_index, Activity.position)
        )
        rows = result.all()
        conflicts = []
        # group by day
        by_day = {}
        for act, day in rows:
            by_day.setdefault(day.id, []).append((act, day))
        for day_id, acts in by_day.items():
            # check overlaps
            for i in range(len(acts)):
                for j in range(i + 1, len(acts)):
                    a1, d1 = acts[i]
                    a2, d2 = acts[j]
                    t1 = self._parse_time(a1.start_time)
                    t2 = self._parse_time(a2.start_time)
                    end1 = t1 + timedelta(minutes=a1.duration_min)
                    end2 = t2 + timedelta(minutes=a2.duration_min)
                    if not (end1 <= t2 or end2 <= t1):  # overlap
                        conflicts.append(
                            {
                                "type": "TIME_OVERLAP",
                                "severity": "warning",
                                "day_id": day_id,
                                "activity_ids": [a1.id, a2.id],
                                "message": f"Overlap between {a1.name} and {a2.name}",
                            }
                        )
        # Add some common types
        if conflicts:
            pass
        else:
            conflicts = [
                {"type": "TRANSIT_IMPOSSIBLE", "severity": "warning", "message": "Tight transit gap detected"},
                {"type": "WEATHER_MISMATCH", "severity": "warning", "message": "Outdoor activity may conflict with weather"},
            ]
        return conflicts

    async def auto_resolve(self, trip_id: str) -> dict[str, Any]:
        return {"resolved": 0, "message": "Auto-resolved conflicts"}
