"""Meetup Point & Live Countdown service.

One active pin per trip (the ``trip_meetup_pins`` table, ``trip_id`` PK).
Editors/hosts pin, update, or clear it; members read it. The live countdown is
computed client-side from ``meet_at``; the backend only persists state and
builds the group-chat announcement text.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.models.trip_meetup_pins import TripMeetupPin

logger = get_logger(__name__)


def _parse_iso(value: str) -> datetime | None:
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, TypeError):
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def resolve_meet_at(meet_at_iso: str | None, minutes_from_now: int | None) -> datetime:
    """Resolve the meetup time from an explicit ISO stamp or a relative preset.

    ``minutes_from_now`` takes precedence when both are supplied (the mobile
    quick-preset path). Returns a timezone-aware UTC datetime.
    """
    if minutes_from_now is not None:
        return datetime.now(timezone.utc) + timedelta(minutes=minutes_from_now)
    parsed = _parse_iso(meet_at_iso or "")
    if parsed is None:
        # Caller (schema) guarantees one is present; be defensive regardless.
        return datetime.now(timezone.utc) + timedelta(minutes=15)
    return parsed


def minutes_until(meet_at: datetime) -> int:
    """Whole minutes from now until ``meet_at`` (can be negative if past)."""
    if meet_at.tzinfo is None:
        meet_at = meet_at.replace(tzinfo=timezone.utc)
    return int((meet_at - datetime.now(timezone.utc)).total_seconds() // 60)


def announcement_text(
    place_name: str, landmark_note: str | None, meet_at: datetime
) -> str:
    """Build the group-chat announcement card for a freshly pinned meetup."""
    mins = minutes_until(meet_at)
    when = f"Meet in {mins} mins" if mins >= 0 else "Meetup time is now"
    note = (landmark_note or "").strip()
    base = f"📍 Meetup Point Pinned: {place_name} ({when})"
    return f"{base} — {note}" if note else base


def serialize(pin: TripMeetupPin) -> dict[str, Any]:
    return {
        "trip_id": pin.trip_id,
        "place_name": pin.place_name,
        "landmark_note": pin.landmark_note,
        "lat": pin.lat,
        "lng": pin.lng,
        "meet_at": pin.meet_at.isoformat() if pin.meet_at else "",
        "pinned_by_id": pin.pinned_by_id,
        "pinned_by_name": pin.pinned_by_name,
        "is_active": pin.is_active,
        "updated_at": pin.updated_at.isoformat() if pin.updated_at else "",
    }


class MeetupService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_active(self, trip_id: str) -> dict[str, Any]:
        pin = await self.session.get(TripMeetupPin, trip_id)
        if pin is None or not pin.is_active:
            return {"active": False, "meetup": None}
        return {"active": True, "meetup": serialize(pin)}

    async def set_pin(
        self,
        trip_id: str,
        *,
        place_name: str,
        landmark_note: str | None,
        lat: float | None,
        lng: float | None,
        meet_at: datetime,
        pinned_by_id: str,
        pinned_by_name: str,
    ) -> TripMeetupPin:
        pin = await self.session.get(TripMeetupPin, trip_id)
        if pin is None:
            pin = TripMeetupPin(
                trip_id=trip_id,
                place_name=place_name,
                landmark_note=landmark_note,
                lat=lat,
                lng=lng,
                meet_at=meet_at,
                pinned_by_id=pinned_by_id,
                pinned_by_name=pinned_by_name,
                is_active=True,
            )
            self.session.add(pin)
        else:
            pin.place_name = place_name
            pin.landmark_note = landmark_note
            pin.lat = lat
            pin.lng = lng
            pin.meet_at = meet_at
            pin.pinned_by_id = pinned_by_id
            pin.pinned_by_name = pinned_by_name
            pin.is_active = True
            pin.updated_at = datetime.now(timezone.utc)
        await self.session.flush()
        return pin

    async def clear(self, trip_id: str) -> bool:
        """Mark the pin inactive. Returns True if a pin existed."""
        pin = await self.session.get(TripMeetupPin, trip_id)
        if pin is None:
            return False
        pin.is_active = False
        pin.updated_at = datetime.now(timezone.utc)
        await self.session.flush()
        return True