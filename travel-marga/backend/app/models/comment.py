"""Trip comments on days/activities."""

from __future__ import annotations
from sqlalchemy import Uuid

import enum
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy import String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    enum_type,
    id_column,
    ts_nullable_column,
    updated_at_column,
)


class CommentTargetType(enum.Enum):
    DAY = "day"
    ACTIVITY = "activity"


class Comment(Base):
    __tablename__ = "comments"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("trips.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    target_type: Mapped[CommentTargetType] = mapped_column(
        enum_type(CommentTargetType), nullable=False
    )
    target_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    deleted_at: Mapped[datetime | None] = ts_nullable_column()
    created_at = created_at_column()
    updated_at = updated_at_column()

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Comment {self.id} {self.target_type.value}:{self.target_id}>"