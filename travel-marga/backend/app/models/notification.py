"""Real-time notifications dispatched over WebSocket."""

from __future__ import annotations
from sqlalchemy import Uuid

import sqlalchemy as sa
from sqlalchemy import JSON, Boolean, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    id_column,
    ts_nullable_column,
)


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = id_column()
    user_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    trip_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("trips.id", ondelete="CASCADE"), index=True, nullable=True
    )
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at = created_at_column()

    __table_args__ = (
        sa.Index("ix_notifications_user_read_created", "user_id", "is_read", sa.desc("created_at")),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Notification {self.id} user={self.user_id} type={self.event_type}>"