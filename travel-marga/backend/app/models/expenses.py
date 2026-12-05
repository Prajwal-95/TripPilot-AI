"""Expenses (shared group spending)."""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import date, datetime

from sqlalchemy import (
    Date,
    Float,
    Integer,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    money_column,
    ts_column,
    ts_nullable_column,
    updated_at_column,
)


class Expense(Base):
    __tablename__ = "expenses"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    paid_by_user_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    description: Mapped[str] = mapped_column(String(200), nullable=False)
    amount_minor: Mapped[int] = money_column()
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="USD")
    # fx_rate is a *multiplier*, not money. Stored as float for simplicity.
    fx_rate: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    category: Mapped[str] = mapped_column(String(30), nullable=False, default="other")
    spent_on: Mapped[date] = mapped_column(Date, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    deleted_at: Mapped[datetime | None] = ts_nullable_column()
    created_at = ts_column()
    updated_at = updated_at_column()

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None
