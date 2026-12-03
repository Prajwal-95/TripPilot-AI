"""Receipt OCR itemized split tracking (Suite 1: Smart Indian FinTech).

This model stores parsed items from receipt OCR that can be individually
assigned to trip members for accurate expense splitting.
"""

from __future__ import annotations

from sqlalchemy import JSON, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    money_column,
    ts_column,
)


class ReceiptItem(Base):
    """An itemized line item from a receipt for precise expense splitting."""

    __tablename__ = "receipt_items"

    id: Mapped[str] = id_column()
    expense_id: Mapped[str] = fk_column("expenses.id")
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    price_minor: Mapped[int] = money_column()
    assigned_user_ids: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    ocr_confidence: Mapped[float | None] = mapped_column(nullable=True)
    created_at = ts_column()

    @property
    def total_price_minor(self) -> int:
        """Calculate total price (quantity * unit price) in minor units."""
        return self.price_minor * self.quantity

    def __repr__(self) -> str:
        return f"<ReceiptItem {self.id} {self.name!r} x{self.quantity}>"