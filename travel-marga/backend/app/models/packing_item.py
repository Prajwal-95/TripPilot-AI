"""Shared packing checklist items for a trip."""

from __future__ import annotations
from sqlalchemy import Uuid

import sqlalchemy as sa
from sqlalchemy import Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    id_column,
    ts_nullable_column,
    updated_at_column,
)


class PackingItem(Base):
    __tablename__ = "packing_items"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("trips.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False, default="General")
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    assigned_to: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    is_packed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    packed_by: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    packed_at: Mapped[object | None] = ts_nullable_column()
    created_by: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    created_at = created_at_column()
    updated_at = updated_at_column()

    __table_args__ = (
        sa.Index("ix_packing_items_trip_category", "trip_id", "category"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<PackingItem {self.id} name={self.name!r}>"