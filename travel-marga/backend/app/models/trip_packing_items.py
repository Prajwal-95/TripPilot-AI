"""AI smart packing list items + shared group checklist.

Each row is either a *personal* item (private to ``owner_user_id``) or a
*group* item (``scope == 'group'``) that any trip member can see, claim, and
check off.
"""

from __future__ import annotations
from sqlalchemy import Uuid

from sqlalchemy import Boolean, CheckConstraint, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, fk_column, id_column, ts_column


class TripPackingItem(Base):
    __tablename__ = "trip_packing_items"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    scope: Mapped[str] = mapped_column(String(16), nullable=False, default="personal")
    owner_user_id: Mapped[str | None] = mapped_column(Uuid(as_uuid=False), index=True, nullable=True)
    created_by_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False, default="essentials")
    item_name: Mapped[str] = mapped_column(Text, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    is_packed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    claimed_by_id: Mapped[str | None] = mapped_column(Uuid(as_uuid=False), nullable=True)
    claimed_by_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at = ts_column()

    __table_args__ = (
        CheckConstraint("scope IN ('personal', 'group')", name="ck_trip_packing_scope"),
        CheckConstraint("quantity >= 1", name="ck_trip_packing_quantity"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<TripPackingItem {self.id} {self.item_name!r} {self.scope}>"