"""Trip photos for Post-Trip Retrospective (Suite 5: Wrapped & Media Hub).

Geo-tagged photo vault that automatically matches photos to activities.
"""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import datetime
from typing import Any

from sqlalchemy import Float, JSON, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    id_column,
)


class TripPhoto(Base):
    """A photo uploaded for a trip, optionally geo-tagged and matched to activity/day."""

    __tablename__ = "trip_photos"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("trips.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    activity_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("activities.id", ondelete="SET NULL"), nullable=True, index=True
    )
    day_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("days.id", ondelete="SET NULL"), nullable=True, index=True
    )
    photo_url: Mapped[str] = mapped_column(String(1000), nullable=False)
    caption: Mapped[str | None] = mapped_column(Text, nullable=True)
    taken_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    photo_metadata: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=True, default=dict)
    created_at = created_at_column()

    def __repr__(self) -> str:
        return f"<TripPhoto {self.id} trip={self.trip_id} user={self.user_id}>"
