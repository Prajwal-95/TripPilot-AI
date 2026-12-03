"""A single day inside an itinerary version."""

from __future__ import annotations

from datetime import date

import sqlalchemy as sa
from sqlalchemy import Date, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    ts_column,
    updated_at_column,
)


class Day(Base):
    __tablename__ = "days"
    __table_args__ = (
        sa.UniqueConstraint(
            "itinerary_version_id",
            "day_index",
            name="uq_days_itinerary_version_day_index",
            deferrable=True,
            initially="DEFERRED",
        ),
    )

    id: Mapped[str] = id_column()
    itinerary_version_id: Mapped[str] = fk_column("itinerary_versions.id")
    date: Mapped[date] = mapped_column(Date, nullable=False)
    day_index: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    theme: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at = ts_column()
    updated_at = updated_at_column()
