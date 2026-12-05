"""Activities (a single stop on a day)."""

from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy import (
    BigInteger,
    Boolean,
    Float,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    ts_column,
    updated_at_column,
)


class Activity(Base):
    __tablename__ = "activities"
    __table_args__ = (
        sa.UniqueConstraint(
            "day_id",
            "position",
            name="uq_activities_day_id_position",
            deferrable=True,
            initially="DEFERRED",
        ),
    )

    id: Mapped[str] = id_column()
    day_id: Mapped[str] = fk_column("days.id")
    position: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(30), nullable=False, default="sightseeing")
    start_time: Mapped[str] = mapped_column(String(10), nullable=False, default="09:00")
    duration_min: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    estimated_cost_minor: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    location_name: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    location_unverified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    priority: Mapped[str] = mapped_column(String(16), nullable=False, default="flexible")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at = ts_column()
    updated_at = updated_at_column()
