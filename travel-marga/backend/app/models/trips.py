"""Trips (the core entity)."""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import date, datetime
from typing import Any

from sqlalchemy import ARRAY, JSON, Date, Integer, String, BigInteger, Boolean, ForeignKey, Text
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
    owner_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    destination: Mapped[str] = mapped_column(String(200), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    travelers: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    budget_minor: Mapped[int] = money_column()
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="USD")
    estimated_budget_inr: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    preferences: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list, nullable=False)
    is_public: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    forked_from_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("trips.id", ondelete="SET NULL"), nullable=True, index=True
    )
    fork_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    shared_drive_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    shared_drive_label: Mapped[str | None] = mapped_column(String(255), nullable=True)
    deleted_at: Mapped[datetime | None] = ts_nullable_column()
    created_at = created_at_column()
    updated_at = updated_at_column()

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None

    @property
    def trip_days(self) -> int:
        return (self.end_date - self.start_date).days + 1
