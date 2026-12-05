"""Cached external weather forecasts keyed by trip + date."""

from __future__ import annotations
from sqlalchemy import Uuid

import sqlalchemy as sa
from datetime import date

from sqlalchemy import Date, Float, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    id_column,
    updated_at_column,
)


class WeatherCache(Base):
    __tablename__ = "weather_cache"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False),
        sa.ForeignKey("trips.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    date: Mapped[date] = mapped_column(Date, nullable=False)
    temperature_max: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    temperature_min: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    precipitation_probability: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    condition: Mapped[str] = mapped_column(String(32), nullable=False, default="unknown")
    is_outdoor_friendly: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=True
    )
    updated_at = updated_at_column()

    __table_args__ = (
        sa.UniqueConstraint("trip_id", "date", name="uq_weather_cache_trip_date"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<WeatherCache {self.trip_id} {self.date} {self.condition}>"