"""Expense splits (who owes how much for a single expense)."""

from __future__ import annotations
from sqlalchemy import Uuid

from sqlalchemy import String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    money_column,
    ts_column,
)


class ExpenseSplit(Base):
    __tablename__ = "expense_splits"

    id: Mapped[str] = id_column()
    expense_id: Mapped[str] = fk_column("expenses.id")
    user_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    share_minor: Mapped[int] = money_column()
    created_at = ts_column()

    __table_args__ = (
        UniqueConstraint("expense_id", "user_id", name="uq_expense_split_expense_user"),
    )
