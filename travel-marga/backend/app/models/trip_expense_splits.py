"""Per-person share of a single :class:`TripExpense`."""

from __future__ import annotations
from sqlalchemy import Uuid

from decimal import Decimal

from sqlalchemy import Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    ts_column,
)


class TripExpenseSplit(Base):
    __tablename__ = "trip_expense_splits"

    id: Mapped[str] = id_column()
    expense_id: Mapped[str] = fk_column("trip_expenses.id")
    user_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    user_name: Mapped[str] = mapped_column(String(255), nullable=False)
    share_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    created_at = ts_column()

    def __repr__(self) -> str:  # pragma: no cover
        return f"<TripExpenseSplit {self.user_id} {self.share_amount}>"