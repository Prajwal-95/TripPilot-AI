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


class _ItinerarySourceEnum(SAEnum):
    """Accept both Supabase's lowercase values and Alembic's uppercase names.

    ``supabase/schema.sql`` defines ``source TEXT CHECK (source IN ('ai',
    'manual'))`` while the legacy Alembic enum stores member names (``AI``/
    ``MANUAL``). A plain ``SAEnum`` raises ``LookupError`` when SQLAlchemy reads
    a lowercase value written by ``generate_itinerary`` through PostgREST,
    which made ``GET /itinerary`` return 500. Normalise both directions here.
    """

    def _object_value_for_elem(self, elem: str) -> Any:
        if isinstance(elem, str):
            try:
                return ItineraryVersionSource(elem.lower())
            except ValueError:
                pass
        return super()._object_value_for_elem(elem)

    def _db_value_for_elem(self, elem: Any) -> Any:
        if isinstance(elem, str):
            try:
                return super()._db_value_for_elem(ItineraryVersionSource(elem.lower()))
            except ValueError:
                pass
        return super()._db_value_for_elem(elem)


class ItineraryVersion(Base):
    __tablename__ = "itinerary_versions"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    version_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    source: Mapped[ItineraryVersionSource] = mapped_column(
        _ItinerarySourceEnum(
            ItineraryVersionSource,
            name="itineraryversionsource",
            values_callable=lambda enum_type: [member.value for member in enum_type],
            native_enum=False,
            validate_strings=False,
        ),
        nullable=False,
        default=ItineraryVersionSource.MANUAL,
    )
    is_current: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    generation_meta: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at = ts_column()

    __table_args__ = (
        UniqueConstraint("trip_id", "version_number", name="uq_itinerary_version_trip_version"),
    )
