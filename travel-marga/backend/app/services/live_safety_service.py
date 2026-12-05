"""Live Trip Mode service: safety check-ins, status aggregation, destination
emergency numbers, and cab-driver translation cards.

Everything degrades gracefully: emergency numbers fall back to safe
international defaults and the cab card falls back to English-only when the LLM
is unavailable (so it never fails offline / in tests).
"""

from __future__ import annotations

import json
import math
from datetime import date as _date, datetime, time as _time, timedelta, timezone
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.integrations.llm import get_llm_provider
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.trip_live_locations import TripLiveLocation
from app.models.trip_safety_checkins import TripSafetyCheckin

logger = get_logger(__name__)

# Priority ordering for the deterministic re-organizer (lower rank = keep first).
_PRIORITY_RANK = {"must_see": 0, "flexible": 1, "optional": 2}
_VALID_PRIORITIES = tuple(_PRIORITY_RANK.keys())

# Travel estimator knobs (mirror the frontend transit-utils heuristic).
_EARTH_RADIUS_KM = 6371.0
_URBAN_ROUTE_MULTIPLIER = 1.35
_WALK_SPEED_KMH = 5.0
_TRANSIT_SPEED_KMH = 22.0
_DRIVE_SPEED_KMH = 35.0
_WALK_MAX_KM = 1.2
_TRANSIT_MAX_KM = 8.0
_MIN_WALK_MINUTES = 2
_GRACE_MINUTES = 15
_DAYLIGHT_CUTOFF = _time(21, 0)


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlng / 2) ** 2
    )
    return _EARTH_RADIUS_KM * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def estimate_travel_minutes(
    lat1: float, lng1: float, lat2: float, lng2: float
) -> int:
    """Estimate door-to-door minutes between two coordinates (urban multiplier)."""
    route_km = _haversine_km(lat1, lng1, lat2, lng2) * _URBAN_ROUTE_MULTIPLIER
    if route_km < _WALK_MAX_KM:
        return max(_MIN_WALK_MINUTES, round((route_km / _WALK_SPEED_KMH) * 60))
    if route_km <= _TRANSIT_MAX_KM:
        return round((route_km / _TRANSIT_SPEED_KMH) * 60)
    return round((route_km / _DRIVE_SPEED_KMH) * 60)


def _parse_local_naive(iso: str) -> datetime:
    """Parse an ISO timestamp into a naive local wall-clock datetime."""
    dt = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    if dt.tzinfo is not None:
        dt = dt.replace(tzinfo=None)
    return dt


def _combine(day_date: _date, hhmm: str) -> datetime:
    try:
        t = _time.fromisoformat(hhmm)
    except ValueError:
        t = _time(9, 0)
    return datetime.combine(day_date, t)


def _activity_dict(a: Activity, *, day_id: str | None = None, position: int | None = None) -> dict[str, Any]:
    return {
        "id": a.id,
        "day_id": day_id or a.day_id,
        "position": position if position is not None else a.position,
        "name": a.name,
        "category": a.category,
        "start_time": a.start_time,
        "duration_min": a.duration_min,
        "estimated_cost_minor": a.estimated_cost_minor,
        "location_name": a.location_name,
        "lat": a.lat,
        "lng": a.lng,
        "location_unverified": a.location_unverified,
        "notes": a.notes,
        "priority": getattr(a, "priority", "flexible") or "flexible",
        "version": a.version,
    }

# Status → (emoji, short label, past-tense phrase)
_STATUS_META = {
    "reached_safely": ("✅", "Reached Safely", "checked in: Reached Safely"),
    "heading_next": ("🚕", "Heading to Next", "is Heading to Next Stop"),
    "need_help": ("🚨", "Need Help", "needs help"),
}


def announcement_text(name: str, status: str, place_name: str | None) -> str:
    """Build the group-chat announcement string for a check-in."""
    place = (place_name or "").strip()
    if status == "need_help":
        return f"🚨 SOS / Need Help from {name} — please check in immediately!"
    if status == "heading_next":
        if place:
            return f"🚕 {name} is Heading to Next Stop: {place}"
        return f"🚕 {name} is Heading to the Next Stop"
    # reached_safely
    if place:
        return f"✅ {name} checked in: Reached Safely at {place}"
    return f"✅ {name} checked in: Reached Safely"


# --------------------------------------------------------------------------- #
# Destination-aware emergency numbers
# --------------------------------------------------------------------------- #
_INDIA = {
    "police": ["112", "100"],
    "ambulance": ["108", "112"],
    "women_helpline": ["1091", "181"],
    "tourist_helpline": ["1363"],
    "safety_tip": "In India, 112 is the unified emergency number. Keep your hotel's address saved offline.",
}
_INTERNATIONAL = {
    "police": ["112"],
    "ambulance": ["112"],
    "women_helpline": ["112"],
    "tourist_helpline": ["112"],
    "safety_tip": "112 works across the EU and most GSM networks worldwide. Confirm local numbers on arrival.",
}
_COUNTRY_HINTS = {
    "india": _INDIA,
    "goa": _INDIA,
    "delhi": _INDIA,
    "mumbai": _INDIA,
    "bengaluru": _INDIA,
    "bangalore": _INDIA,
    "karnataka": _INDIA,
    "jaipur": _INDIA,
    "agra": _INDIA,
    "manali": _INDIA,
    "kerala": _INDIA,
    "tamil nadu": _INDIA,
}


def emergency_info(destination: str) -> dict[str, Any]:
    dest = (destination or "").lower()
    for hint, data in _COUNTRY_HINTS.items():
        if hint in dest:
            return {
                "police": data["police"],
                "ambulance": data["ambulance"],
                "women_helpline": data["women_helpline"],
                "tourist_helpline": data["tourist_helpline"],
                "safety_tip": data["safety_tip"],
            }
    return {
        "police": _INTERNATIONAL["police"],
        "ambulance": _INTERNATIONAL["ambulance"],
        "women_helpline": _INTERNATIONAL["women_helpline"],
        "tourist_helpline": _INTERNATIONAL["tourist_helpline"],
        "safety_tip": _INTERNATIONAL["safety_tip"],
    }


# Local-language fallback for the cab card (used when the LLM is unavailable).
_CAB_FALLBACK = {
    "india": {"local": "कृपया मुझे इस पते पर ले चलें", "phonetic": "Kripya mujhe is pate par le chalen", "language": "Hindi"},
    "goa": {"local": "कृपया मुझे इस पते पर ले चलें", "phonetic": "Kripya mujhe is pate par le chalen", "language": "Hindi"},
    "japan": {"local": "この住所までお願いします", "phonetic": "Kono jūsho made onegaishimasu", "language": "Japanese"},
    "thailand": {"local": "กรุณาพาฉัน�ไปที่ที่อยู่นี้", "phonetic": "Karuna pha chan pai thi thi yu ni", "language": "Thai"},
    "france": {"local": "S'il vous plaît, emmenez-moi à cette adresse", "phonetic": "Seel voo play, emmone mwah a set adresse", "language": "French"},
}


def _cab_fallback(destination: str) -> dict[str, Any]:
    dest = (destination or "").lower()
    for hint, data in _CAB_FALLBACK.items():
        if hint in dest:
            return data
    return {"local": "", "phonetic": "", "language": ""}


class LiveSafetyService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def record_checkin(
        self,
        trip_id: str,
        *,
        user_id: str,
        user_name: str,
        status: str,
        place_name: str | None,
        note: str | None,
    ) -> TripSafetyCheckin:
        checkin = TripSafetyCheckin(
            trip_id=trip_id,
            user_id=user_id,
            user_name=user_name,
            status=status,
            place_name=(place_name or None),
            note=(note or None),
        )
        self.session.add(checkin)
        await self.session.flush()
        return checkin

    async def build_status(self, trip_id: str, destination: str) -> dict[str, Any]:
        rows = list(
            (
                await self.session.execute(
                    select(TripSafetyCheckin)
                    .where(TripSafetyCheckin.trip_id == trip_id)
                    .order_by(TripSafetyCheckin.created_at.asc())
                )
            ).scalars().all()
        )

        latest: dict[str, TripSafetyCheckin] = {}
        for r in rows:
            latest[r.user_id] = r  # rows are ascending → last write wins

        latest_member_statuses = [
            self._serialize(c) for c in sorted(latest.values(), key=lambda c: c.created_at, reverse=True)
        ]
        recent_checkins = [self._serialize(c) for c in reversed(rows[-30:])]

        return {
            "latest_member_statuses": latest_member_statuses,
            "recent_checkins": recent_checkins,
            "emergency_info": emergency_info(destination),
        }

    @staticmethod
    def _serialize(c: TripSafetyCheckin) -> dict:
        return {
            "id": c.id,
            "user_id": c.user_id,
            "user_name": c.user_name,
            "status": c.status,
            "place_name": c.place_name,
            "note": c.note,
            "created_at": c.created_at.isoformat() if c.created_at else "",
        }

    async def cab_card(self, *, place_name: str, address: str, destination: str) -> dict[str, Any]:
        system_prompt = (
            "You are a real-time travel translator. Given a place and destination, return ONLY "
            'compact JSON: {"local": <the place/address request written in the primary local '
            "language script>, \"phonetic\": <latin phonetic pronunciation>, \"language\": <language "
            "name>}. Translate a polite request to take the driver to this address. No prose."
        )
        user_prompt = (
            f"Destination: {destination}\nPlace: {place_name}\nAddress: {address}\n"
            "Return the JSON now."
        )
        try:
            provider = get_llm_provider()
            result = await provider.generate(system_prompt, user_prompt)
            if isinstance(result, dict) and (result.get("local") or result.get("phonetic")):
                return {
                    "english": place_name if not address else f"{place_name}, {address}",
                    "local": str(result.get("local") or ""),
                    "phonetic": str(result.get("phonetic") or ""),
                    "language": str(result.get("language") or ""),
                }
        except Exception as exc:  # noqa: BLE001 - translation is best-effort
            logger.warning("cab_card_llm_failed err=%s; using fallback", exc)

        fb = _cab_fallback(destination)
        return {
            "english": place_name if not address else f"{place_name}, {address}",
            "local": fb["local"],
            "phonetic": fb["phonetic"],
            "language": fb["language"],
        }

    # ------------------------------------------------------------------ #
    # Adaptive GPS: delay detection + priority-aware re-organization
    # ------------------------------------------------------------------ #
    async def _load_days(self, trip_id: str) -> tuple[ItineraryVersion | None, list[Day]]:
        version = (
            await self.session.execute(
                select(ItineraryVersion).where(
                    ItineraryVersion.trip_id == trip_id,
                    ItineraryVersion.is_current == True,  # noqa: E712
                )
            )
        ).scalar_one_or_none()
        if version is None:
            return None, []
        days = list(
            (
                await self.session.execute(
                    select(Day)
                    .where(Day.itinerary_version_id == version.id)
                    .order_by(Day.day_index)
                )
            ).scalars().all()
        )
        return version, days

    async def _day_activities(self, day: Day) -> list[Activity]:
        return list(
            (
                await self.session.execute(
                    select(Activity)
                    .where(Activity.day_id == day.id)
                    .order_by(Activity.position)
                )
            ).scalars().all()
        )

    async def location_ping(
        self,
        trip_id: str,
        *,
        user_id: str,
        user_name: str,
        lat: float,
        lng: float,
        current_time_iso: str,
        day_number: int,
        accuracy_m: float | None,
    ) -> dict[str, Any]:
        now = _parse_local_naive(current_time_iso)
        _version, days = await self._load_days(trip_id)
        day = next((d for d in days if d.day_index == day_number), None)

        is_delayed = False
        delay_minutes = 0
        next_stop_id: str | None = None
        reason = "No itinerary for this day yet."

        if day is not None:
            acts = await self._day_activities(day)
            # Next unvisited stop = first activity whose scheduled end is still ahead.
            next_stop: Activity | None = None
            for a in acts:
                if _combine(day.date, a.start_time) + timedelta(minutes=a.duration_min) > now:
                    next_stop = a
                    break

            if next_stop is None:
                reason = "All stops for the day are complete — you're on track."
            else:
                next_stop_id = next_stop.id
                scheduled_start = _combine(day.date, next_stop.start_time)
                travel = 0
                if next_stop.lat is not None and next_stop.lng is not None:
                    travel = estimate_travel_minutes(lat, lng, next_stop.lat, next_stop.lng)
                projected = now + timedelta(minutes=travel)
                lateness = int((projected - scheduled_start).total_seconds() // 60)
                if projected > scheduled_start + timedelta(minutes=_GRACE_MINUTES):
                    is_delayed = True
                    delay_minutes = max(lateness, _GRACE_MINUTES + 1)
                    reason = (
                        f"Running ~{delay_minutes} min behind for "
                        f"{next_stop.name} (incl. ~{travel} min travel)."
                    )
                else:
                    reason = f"On track for {next_stop.name} (~{travel} min away)."

        # Upsert the live location row.
        existing = await self.session.get(TripLiveLocation, (trip_id, user_id))
        if existing is None:
            existing = TripLiveLocation(
                trip_id=trip_id,
                user_id=user_id,
                user_name=user_name,
                lat=lat,
                lng=lng,
                accuracy_m=accuracy_m,
                delay_minutes=delay_minutes,
            )
            self.session.add(existing)
        else:
            existing.user_name = user_name
            existing.lat = lat
            existing.lng = lng
            existing.accuracy_m = accuracy_m
            existing.delay_minutes = delay_minutes
            existing.updated_at = datetime.now(timezone.utc)
        await self.session.flush()

        return {
            "is_delayed": is_delayed,
            "delay_minutes": delay_minutes,
            "next_stop_id": next_stop_id,
            "reason": reason,
        }

    def _deterministic_reorganize(
        self,
        *,
        remaining: list[Activity],
        today_day_id: str,
        tomorrow_day_id: str | None,
        now: datetime,
        day_date: _date,
        lat: float,
        lng: float,
    ) -> dict[str, Any]:
        """Priority-aware fallback: keep must_see, trim optional/flexible first."""
        # Order: priority rank, then nearest to the user's current position.
        def sort_key(a: Activity) -> tuple[int, float]:
            rank = _PRIORITY_RANK.get(getattr(a, "priority", "flexible"), 1)
            dist = (
                _haversine_km(lat, lng, a.lat, a.lng)
                if a.lat is not None and a.lng is not None
                else 999.0
            )
            return (rank, dist)

        ordered = sorted(remaining, key=sort_key)
        cutoff = datetime.combine(day_date, _DAYLIGHT_CUTOFF)
        cursor = now
        prev_lat, prev_lng = lat, lng
        kept: list[Activity] = []
        moved: list[Activity] = []
        dropped: list[Activity] = []
        new_position = 1

        for a in ordered:
            travel = (
                estimate_travel_minutes(prev_lat, prev_lng, a.lat, a.lng)
                if a.lat is not None and a.lng is not None
                else 0
            )
            start = cursor + timedelta(minutes=travel)
            end = start + timedelta(minutes=a.duration_min)
            if end <= cutoff:
                a.start_time = start.strftime("%H:%M")
                kept.append(a)
                cursor = end
                if a.lat is not None and a.lng is not None:
                    prev_lat, prev_lng = a.lat, a.lng
                new_position += 1
            elif getattr(a, "priority", "flexible") == "must_see" and tomorrow_day_id:
                moved.append(a)
            else:
                dropped.append(a)

        kept_names = ", ".join(a.name for a in kept) or "none"
        summary = (
            f"Kept {len(kept)} stop(s) in a tighter, proximity-first order ({kept_names}); "
            f"moved {len(moved)} must-see stop(s) to tomorrow; "
            f"trimmed {len(dropped)} optional/flexible stop(s) to save time."
        )
        return {
            "summary_reason": summary,
            "updated_today_activities": [
                _activity_dict(a, day_id=today_day_id, position=i + 1)
                for i, a in enumerate(kept)
            ],
            "moved_to_tomorrow": [
                _activity_dict(a, day_id=tomorrow_day_id or a.day_id) for a in moved
            ],
            "dropped_activities": [_activity_dict(a) for a in dropped],
        }

    async def reorganize(
        self,
        trip_id: str,
        *,
        lat: float,
        lng: float,
        current_time_iso: str,
        day_number: int,
        visited_activity_ids: list[str],
        delay_minutes: int,
        destination: str,
    ) -> dict[str, Any]:
        now = _parse_local_naive(current_time_iso)
        _version, days = await self._load_days(trip_id)
        day = next((d for d in days if d.day_index == day_number), None)
        if day is None:
            return {
                "summary_reason": "No itinerary found for the requested day.",
                "updated_today_activities": [],
                "moved_to_tomorrow": [],
                "dropped_activities": [],
            }

        tomorrow = next((d for d in days if d.day_index == day_number + 1), None)
        visited = set(visited_activity_ids or [])
        acts = await self._day_activities(day)
        remaining = [a for a in acts if a.id not in visited]

        # Try the LLM first; fall back to the deterministic priority sort.
        try:
            provider = get_llm_provider()
            payload = {
                "destination": destination,
                "current_lat": lat,
                "current_lng": lng,
                "current_local_time": now.strftime("%Y-%m-%d %H:%M"),
                "delay_minutes": delay_minutes,
                "remaining_stops": [_activity_dict(a) for a in remaining],
                "tomorrow_stops": (
                    [_activity_dict(a) for a in await self._day_activities(tomorrow)]
                    if tomorrow is not None
                    else []
                ),
            }
            system_prompt = (
                "You are an expert real-time travel re-optimizer. Reorganize the remaining "
                "stops for today so they fit realistic remaining daylight/operating hours. "
                "Rules: (1) NEVER drop a 'must_see' stop if avoidable — tighten durations, "
                "reorder by proximity to the current GPS, or move overflow must_see stops to "
                "tomorrow; (2) trim or drop 'optional' then 'flexible' stops first when time is "
                "tight; (3) recompute realistic start_time (HH:MM) slots. Return ONLY JSON: "
                '{"summary_reason": str, "updated_today_activities": [activity with id and new '
                'start_time], "moved_to_tomorrow": [activity], "dropped_activities": [activity]}. '
                "Preserve each activity's id. No prose."
            )
            result = await provider.generate(system_prompt, json.dumps(payload))
            if (
                isinstance(result, dict)
                and "updated_today_activities" in result
                and isinstance(result.get("updated_today_activities"), list)
            ):
                # Guarantee every must_see stop survives (move any missing to tomorrow).
                kept_ids = {a.get("id") for a in result["updated_today_activities"]}
                dropped = list(result.get("dropped_activities") or [])
                moved = list(result.get("moved_to_tomorrow") or [])
                for a in remaining:
                    if getattr(a, "priority", "flexible") == "must_see" and a.id not in kept_ids:
                        if not any(m.get("id") == a.id for m in moved):
                            moved.append(_activity_dict(a, day_id=tomorrow.day_id if tomorrow else a.day_id))
                return {
                    "summary_reason": str(result.get("summary_reason") or "Reorganized by priority."),
                    "updated_today_activities": result["updated_today_activities"],
                    "moved_to_tomorrow": moved,
                    "dropped_activities": dropped,
                }
        except Exception as exc:  # noqa: BLE001 - re-organization is best-effort
            logger.warning("reorganize_llm_failed err=%s; using fallback", exc)

        return self._deterministic_reorganize(
            remaining=remaining,
            today_day_id=day.id,
            tomorrow_day_id=tomorrow.id if tomorrow else None,
            now=now,
            day_date=day.date,
            lat=lat,
            lng=lng,
        )

    async def apply_reorganization(
        self,
        trip_id: str,
        *,
        day_number: int,
        updated_today_activities: list[dict[str, Any]],
        moved_to_tomorrow: list[dict[str, Any]],
    ) -> dict[str, Any]:
        _version, days = await self._load_days(trip_id)
        day = next((d for d in days if d.day_index == day_number), None)
        if day is None:
            raise ValueError("Day not found for trip")
        tomorrow = next((d for d in days if d.day_index == day_number + 1), None)

        updated_count = 0
        moved_count = 0

        kept_ids = {p.get("id") for p in updated_today_activities if p.get("id")}
        moved_ids = {p.get("id") for p in moved_to_tomorrow if p.get("id")}

        # Drop activities that are neither kept nor moved (trimmed optional/flexible).
        existing = list(
            (
                await self.session.execute(
                    select(Activity).where(Activity.day_id == day.id)
                )
            ).scalars().all()
        )
        for act in existing:
            if act.id not in kept_ids and act.id not in moved_ids:
                await self.session.delete(act)

        # Update kept/reordered activities in today with fresh sequential positions.
        for i, payload in enumerate(updated_today_activities):
            act_id = payload.get("id")
            if not act_id:
                continue
            act = await self.session.get(Activity, act_id)
            if act is None or act.day_id != day.id:
                continue
            if payload.get("start_time"):
                act.start_time = str(payload["start_time"])
            if payload.get("duration_min") is not None:
                try:
                    act.duration_min = int(payload["duration_min"])
                except (TypeError, ValueError):
                    pass
            if payload.get("priority") in _VALID_PRIORITIES:
                act.priority = payload["priority"]
            act.position = (i + 1) * 1000
            updated_count += 1

        # Move overflow must_see stops to tomorrow.
        if tomorrow is not None and moved_to_tomorrow:
            base = await self.session.execute(
                select(Activity.position)
                .where(Activity.day_id == tomorrow.id)
                .order_by(Activity.position.desc())
                .limit(1)
            )
            last = base.scalar() or 0
            for payload in moved_to_tomorrow:
                act_id = payload.get("id")
                if not act_id:
                    continue
                act = await self.session.get(Activity, act_id)
                if act is None:
                    continue
                last += 1000
                act.day_id = tomorrow.id
                act.position = last
                if payload.get("priority") in _VALID_PRIORITIES:
                    act.priority = payload["priority"]
                moved_count += 1

        await self.session.flush()
        return {
            "day_number": day_number,
            "updated_count": updated_count,
            "moved_count": moved_count,
            "applied": True,
        }