"""Itinerary versions (AI-generated or manual snapshots)."""

from __future__ import annotations

from enum import StrEnum
from typing import Any

from sqlalchemy import JSON, Boolean, Integer, UniqueConstraint
from sqlalchemy import Enum as SAEnum
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    ts_column,
)


class ItineraryVersionSource(StrEnum):
    AI = "ai"
    MANUAL = "manual"


class ItineraryVersion(Base):
    __tablename__ = "itinerary_versions"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    version_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    source: Mapped[ItineraryVersionSource] = mapped_column(
        SAEnum(ItineraryVersionSource), nullable=False, default=ItineraryVersionSource.MANUAL
    )
    is_current: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    generation_meta: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at = ts_column()

    __table_args__ = (
        UniqueConstraint("trip_id", "version_number", name="uq_itinerary_version_trip_version"),
    )
