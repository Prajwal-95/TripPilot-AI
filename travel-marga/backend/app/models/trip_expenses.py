"""Splitwise-style group expenses (shared trip spending + settlements)."""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    ts_column,
    ts_nullable_column,
)


class TripExpense(Base):
    __tablename__ = "trip_expenses"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    paid_by_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    paid_by_name: Mapped[str] = mapped_column(String(255), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(30), nullable=False, default="other")
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="INR")
    split_type: Mapped[str] = mapped_column(String(10), nullable=False, default="equal")
    is_settlement: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at = ts_column()

    def __repr__(self) -> str:  # pragma: no cover
        return f"<TripExpense {self.id} {self.title} {self.amount}>"