"""Trips (the core entity)."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

from sqlalchemy import JSON, Date, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    id_column,
    money_column,
    ts_nullable_column,
    updated_at_column,
)


class Trip(Base):
    __tablename__ = "trips"

    id: Mapped[str] = id_column()
    owner_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    destination: Mapped[str] = mapped_column(String(200), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    travelers: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    budget_minor: Mapped[int] = money_column()
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="USD")
    preferences: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    deleted_at: Mapped[datetime | None] = ts_nullable_column()
    created_at = created_at_column()
    updated_at = updated_at_column()

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None

    @property
    def trip_days(self) -> int:
        return (self.end_date - self.start_date).days + 1
