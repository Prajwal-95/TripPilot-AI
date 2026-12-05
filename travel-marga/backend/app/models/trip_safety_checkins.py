"""Live Trip Mode one-tap safety check-ins."""

from __future__ import annotations
from sqlalchemy import Uuid

from sqlalchemy import CheckConstraint, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, fk_column, id_column, ts_column


class TripSafetyCheckin(Base):
    __tablename__ = "trip_safety_checkins"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    user_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    user_name: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    place_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at = ts_column()

    __table_args__ = (
        CheckConstraint(
            "status IN ('reached_safely', 'heading_next', 'need_help')",
            name="ck_trip_safety_checkin_status",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<TripSafetyCheckin {self.user_id} {self.status}>"