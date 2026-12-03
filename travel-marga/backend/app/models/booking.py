"""Travel bookings (flights, trains, lodging, rental cabs)."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any

from sqlalchemy import JSON, DateTime, Date, Enum, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    ts_column,
    updated_at_column,
)


class BookingType(StrEnum):
    FLIGHT = "flight"
    TRAIN = "train"
    LODGING = "lodging"
    RENTAL_CAB = "rental_cab"


class BookingStatus(StrEnum):
    CONFIRMED = "confirmed"
    WAITLISTED = "waitlisted"
    CANCELLED = "cancelled"


class Booking(Base):
    """A single booking confirmation (flight/train/hotel/cab)."""

    __tablename__ = "bookings"
    __table_args__ = (
        Index("ix_bookings_trip_type", "trip_id", "booking_type"),
        Index("ix_bookings_trip_start", "trip_id", "start_time"),
    )

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    created_by: Mapped[str] = fk_column("users.id")
    booking_type: Mapped[BookingType] = mapped_column(
        Enum(BookingType, name="booking_type"), nullable=False
    )
    provider_name: Mapped[str] = mapped_column(String(128), nullable=False)
    confirmation_code: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[BookingStatus] = mapped_column(
        Enum(BookingStatus, name="booking_status"),
        nullable=False,
        default=BookingStatus.CONFIRMED,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    end_time: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    location_start: Mapped[str | None] = mapped_column(String(255), nullable=True)
    location_end: Mapped[str | None] = mapped_column(String(255), nullable=True)
    details: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    cost: Mapped[Decimal | None] = mapped_column(Text, nullable=True)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="INR")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at = ts_column()
    updated_at = updated_at_column()

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None