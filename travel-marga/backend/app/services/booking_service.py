"""Travel booking CRUD service."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationError
from app.models.booking import Booking, BookingStatus, BookingType
from app.models.trips import Trip


def _parse_datetime(value: str) -> datetime:
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValidationError(f"Invalid datetime '{value}', expected ISO-8601") from exc


def _to_float(value: Decimal | None) -> float | None:
    if value is None:
        return None
    return float(value)


class BookingService:
    """CRUD operations for travel bookings."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def _verify_trip_access(self, trip_id: str, user_id: str) -> None:
        trip = await self.session.get(Trip, trip_id)
        if trip is None:
            raise NotFoundError("Trip not found")

    async def list_bookings(
        self, *, trip_id: str, user_id: str, include_deleted: bool = False
    ) -> list[Booking]:
        await self._verify_trip_access(trip_id, user_id)
        stmt = select(Booking).where(Booking.trip_id == trip_id)
        if not include_deleted:
            stmt = stmt.where(Booking.deleted_at.is_(None))
        stmt = stmt.order_by(Booking.start_time)
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_booking(
        self, *, booking_id: str, trip_id: str, user_id: str
    ) -> Booking:
        booking = await self.session.get(Booking, booking_id)
        if booking is None or booking.deleted_at is not None or booking.trip_id != trip_id:
            raise NotFoundError("Booking not found")
        return booking

    async def create_booking(
        self,
        *,
        trip_id: str,
        user_id: str,
        booking_type: str,
        provider_name: str,
        confirmation_code: str,
        status: str,
        title: str,
        start_time: str,
        end_time: str | None = None,
        location_start: str | None = None,
        location_end: str | None = None,
        details: dict[str, Any] | None = None,
        cost: float | None = None,
        currency: str = "INR",
        notes: str | None = None,
    ) -> Booking:
        await self._verify_trip_access(trip_id, user_id)
        try:
            bt = BookingType(booking_type)
        except ValueError as exc:
            raise ValidationError(f"Invalid booking_type '{booking_type}'") from exc
        try:
            bs = BookingStatus(status)
        except ValueError as exc:
            raise ValidationError(f"Invalid status '{status}'") from exc

        cost_value: Decimal | None = None
        if cost is not None:
            try:
                cost_value = Decimal(str(cost))
            except (InvalidOperation, TypeError) as exc:
                raise ValidationError(f"Invalid cost '{cost}'") from exc

        booking = Booking(
            trip_id=trip_id,
            created_by=user_id,
            booking_type=bt,
            provider_name=provider_name,
            confirmation_code=confirmation_code,
            status=bs,
            title=title,
            start_time=_parse_datetime(start_time),
            end_time=_parse_datetime(end_time) if end_time else None,
            location_start=location_start,
            location_end=location_end,
            details=details,
            cost=cost_value,
            currency=currency,
            notes=notes,
        )
        self.session.add(booking)
        await self.session.flush()
        await self.session.refresh(booking)
        return booking

    async def update_booking(
        self,
        *,
        booking_id: str,
        trip_id: str,
        user_id: str,
        booking_type: str | None = None,
        provider_name: str | None = None,
        confirmation_code: str | None = None,
        status: str | None = None,
        title: str | None = None,
        start_time: str | None = None,
        end_time: str | None = None,
        location_start: str | None = None,
        location_end: str | None = None,
        details: dict[str, Any] | None = None,
        cost: float | None = None,
        currency: str | None = None,
        notes: str | None = None,
    ) -> Booking:
        booking = await self.get_booking(
            booking_id=booking_id, trip_id=trip_id, user_id=user_id
        )
        if booking_type is not None:
            try:
                booking.booking_type = BookingType(booking_type)
            except ValueError as exc:
                raise ValidationError(f"Invalid booking_type '{booking_type}'") from exc
        if provider_name is not None:
            booking.provider_name = provider_name
        if confirmation_code is not None:
            booking.confirmation_code = confirmation_code
        if status is not None:
            try:
                booking.status = BookingStatus(status)
            except ValueError as exc:
                raise ValidationError(f"Invalid status '{status}'") from exc
        if title is not None:
            booking.title = title
        if start_time is not None:
            booking.start_time = _parse_datetime(start_time)
        if end_time is not None:
            booking.end_time = _parse_datetime(end_time) if end_time else None
        if location_start is not None:
            booking.location_start = location_start
        if location_end is not None:
            booking.location_end = location_end
        if details is not None:
            booking.details = details
        if cost is not None:
            try:
                booking.cost = Decimal(str(cost))
            except (InvalidOperation, TypeError) as exc:
                raise ValidationError(f"Invalid cost '{cost}'") from exc
        if currency is not None:
            booking.currency = currency
        if notes is not None:
            booking.notes = notes
        await self.session.flush()
        await self.session.refresh(booking)
        return booking

    async def delete_booking(self, *, booking_id: str, trip_id: str, user_id: str) -> None:
        booking = await self.get_booking(
            booking_id=booking_id, trip_id=trip_id, user_id=user_id
        )
        booking.deleted_at = datetime.now()
        await self.session.flush()

    async def hard_delete_booking(self, *, booking_id: str, trip_id: str, user_id: str) -> None:
        booking = await self.get_booking(
            booking_id=booking_id, trip_id=trip_id, user_id=user_id
        )
        await self.session.delete(booking)
        await self.session.flush()