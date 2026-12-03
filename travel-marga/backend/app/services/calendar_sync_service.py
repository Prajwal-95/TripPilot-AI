"""Calendar sync service: generate per-member tokens and ICS feeds."""

from __future__ import annotations

import secrets
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationError
from app.models.booking import Booking, BookingStatus
from app.models.members import TripMember
from app.models.trips import Trip


def _escape_ics(value: str | None) -> str:
    if value is None:
        return ""
    return value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _fold_line(line: str, limit: int = 75) -> str:
    if len(line) <= limit:
        return line
    out: list[str] = []
    while len(line) > limit:
        out.append(line[:limit])
        line = " " + line[limit:]
    out.append(line)
    return "\r\n".join(out)


def _dt_to_ics(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


class CalendarSyncService:
    """Generates ICS feeds for trip bookings, keyed by per-member calendar tokens."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_or_create_token(self, *, trip_id: str, user_id: str) -> str:
        """Return the calendar token for a user in a trip, generating one if missing."""
        member = await self._get_member(trip_id=trip_id, user_id=user_id)
        if member.calendar_token:
            return member.calendar_token
        token = secrets.token_urlsafe(32)
        member.calendar_token = token
        await self.session.flush()
        await self.session.refresh(member)
        return member.calendar_token

    async def revoke_token(self, *, trip_id: str, user_id: str) -> None:
        member = await self._get_member(trip_id=trip_id, user_id=user_id)
        member.calendar_token = None
        await self.session.flush()

    async def get_member_by_token(self, token: str) -> TripMember:
        result = await self.session.execute(
            select(TripMember).where(TripMember.calendar_token == token)
        )
        member = result.scalar_one_or_none()
        if member is None:
            raise NotFoundError("Calendar token not found")
        return member

    async def build_ics(self, *, token: str) -> str:
        """Build an ICS feed for all confirmed bookings in the trip of the token's member."""
        member = await self.get_member_by_token(token)
        stmt = select(Booking).where(
            Booking.trip_id == member.trip_id,
            Booking.deleted_at.is_(None),
            Booking.status == BookingStatus.CONFIRMED,
        )
        bookings = list((await self.session.execute(stmt)).scalars().all())

        lines: list[str] = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Travel Marga//Calendar Sync//EN",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH",
            "X-WR-CALNAME:Travel Marga Calendar",
        ]

        for booking in bookings:
            lines.append("BEGIN:VEVENT")
            lines.append(f"UID:{booking.id}@travel-marga")
            lines.append(f"DTSTAMP:{_dt_to_ics(booking.created_at)}")
            lines.append(f"DTSTART:{_dt_to_ics(booking.start_time)}")
            if booking.end_time is not None:
                lines.append(f"DTEND:{_dt_to_ics(booking.end_time)}")
            lines.append(f"SUMMARY:{_fold_line(_escape_ics(booking.title))}")
            if booking.location_start:
                lines.append(f"LOCATION:{_fold_line(_escape_ics(booking.location_start))}")
            description_parts: list[str] = []
            if booking.provider_name:
                description_parts.append(f"Provider: {booking.provider_name}")
            if booking.confirmation_code:
                description_parts.append(f"Confirmation: {booking.confirmation_code}")
            if booking.location_end:
                description_parts.append(f"Destination: {booking.location_end}")
            if booking.cost is not None:
                description_parts.append(f"Cost: {booking.cost} {booking.currency}")
            if booking.notes:
                description_parts.append(booking.notes)
            if description_parts:
                lines.append(
                    f"DESCRIPTION:{_fold_line(_escape_ics('; '.join(description_parts)))}"
                )
            lines.append("END:VEVENT")

        lines.append("END:VCALENDAR")
        return "\r\n".join(lines) + "\r\n"

    async def _get_member(self, *, trip_id: str, user_id: str) -> TripMember:
        result = await self.session.execute(
            select(TripMember).where(
                TripMember.trip_id == trip_id, TripMember.user_id == user_id
            )
        )
        member = result.scalar_one_or_none()
        if member is None:
            raise NotFoundError("User is not a member of this trip")
        return member