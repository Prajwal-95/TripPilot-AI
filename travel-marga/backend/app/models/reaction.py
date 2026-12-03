"""Emoji reactions on comments, days, and activities."""

from __future__ import annotations

import enum

import sqlalchemy as sa
from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    id_column,
)


class ReactionTargetType(enum.Enum):
    DAY = "day"
    ACTIVITY = "activity"
    COMMENT = "comment"


class Reaction(Base):
    __tablename__ = "reactions"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = mapped_column(
        String(36), sa.ForeignKey("trips.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    target_type: Mapped[ReactionTargetType] = mapped_column(
        sa.Enum(ReactionTargetType, name="reaction_target_type"), nullable=False
    )
    target_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    emoji: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at = created_at_column()

    __table_args__ = (
        sa.UniqueConstraint(
            "user_id", "target_type", "target_id", "emoji",
            name="uq_reactions_user_target_emoji",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Reaction {self.id} {self.emoji} on {self.target_type.value}:{self.target_id}>"