"""Budget categories for trip expense tracking."""

from __future__ import annotations
from sqlalchemy import Uuid

from sqlalchemy import ForeignKey, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    id_column,
)


class BudgetCategory(Base):
    __tablename__ = "budget_categories"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("trips.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    allocated_amount: Mapped[int] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    color: Mapped[str | None] = mapped_column(String(16), nullable=True)
    created_at = created_at_column()

    def __repr__(self) -> str:  # pragma: no cover
        return f"<BudgetCategory {self.id} name={self.name!r}>"