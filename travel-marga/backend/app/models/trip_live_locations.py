"""Opt-in live GPS location + delay state for Adaptive GPS re-optimization."""

from __future__ import annotations
from sqlalchemy import Uuid

from sqlalchemy import Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, updated_at_column


class TripLiveLocation(Base):
    __tablename__ = "trip_live_locations"

    trip_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("trips.id", ondelete="CASCADE"), primary_key=True
    )
    # No DB-level FK to the user table (mirrors TripSafetyCheckin): the SQLAlchemy
    # user table is `users` while the Supabase schema uses `profiles`.
    user_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True)
    user_name: Mapped[str] = mapped_column(String(255), nullable=False)
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    delay_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at = updated_at_column()

    def __repr__(self) -> str:  # pragma: no cover
        return f"<TripLiveLocation {self.trip_id} {self.user_id} delay={self.delay_minutes}>"