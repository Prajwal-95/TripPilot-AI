"""Group polls (quick democratic decisions inside the trip group chat)."""

from __future__ import annotations
from sqlalchemy import Uuid

from sqlalchemy import Boolean, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, fk_column, id_column, ts_column


class GroupPoll(Base):
    __tablename__ = "group_polls"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    created_by_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    created_by_name: Mapped[str] = mapped_column(String(255), nullable=False)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    allow_multiple: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_closed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at = ts_column()

    def __repr__(self) -> str:  # pragma: no cover
        return f"<GroupPoll {self.id} {self.question!r}>"