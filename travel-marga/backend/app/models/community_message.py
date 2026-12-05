"""Community chat messages (general real-time room)."""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, String, Text, CheckConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, created_at_column, id_column, updated_at_column


class CommunityMessage(Base):
    __tablename__ = "community_messages"

    id: Mapped[str] = id_column()
    sender_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), nullable=False, index=True
    )
    sender_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    sender_avatar: Mapped[str | None] = mapped_column(String(500), nullable=True)
    message_type: Mapped[str] = mapped_column(
        String(20), nullable=False, default="text",
        server_default="text",
    )
    content: Mapped[str] = mapped_column(Text, nullable=False, default="")
    trip_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("trips.id", ondelete="CASCADE"), nullable=True, index=True
    )
    created_at = created_at_column()
    updated_at = updated_at_column()

    __table_args__ = (
        CheckConstraint(
            message_type.in_(["text", "trip_invite"]),
            name="community_messages_message_type_check",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<CommunityMessage {self.id} {self.message_type}>"
