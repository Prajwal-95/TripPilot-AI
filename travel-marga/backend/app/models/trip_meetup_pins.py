"""One active "Meetup Point & Live Countdown" pin per trip.

A single row per ``trip_id`` (Primary Key). Editors/hosts pin, update, or clear
it; members read it. Mirrors ``supabase/patch_meetup_pin.sql`` (the Supabase
table carries RLS + Realtime so the live countdown banner updates every
co-traveler's screen).
"""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, updated_at_column


class TripMeetupPin(Base):
    __tablename__ = "trip_meetup_pins"

    trip_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("trips.id", ondelete="CASCADE"), primary_key=True
    )
    place_name: Mapped[str] = mapped_column(String(300), nullable=False)
    landmark_note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    meet_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # No DB-level FK to the user table (mirrors TripSafetyCheckin): the
    # SQLAlchemy user table is `users` while the Supabase schema uses `profiles`.
    pinned_by_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), nullable=False)
    pinned_by_name: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    updated_at = updated_at_column()

    def __repr__(self) -> str:  # pragma: no cover
        return f"<TripMeetupPin {self.trip_id} active={self.is_active} at={self.meet_at}>"