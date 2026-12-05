"""Activity reactions and ratings."""

from __future__ import annotations
from sqlalchemy import Uuid

import enum

import sqlalchemy as sa
from sqlalchemy import Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    id_column,
)


class ActivityReaction(Base):
    __tablename__ = "activity_reactions"

    id: Mapped[str] = id_column()
    activity_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("activities.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    reaction: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at = created_at_column()

    __table_args__ = (
        sa.UniqueConstraint(
            "user_id", "activity_id", "reaction",
            name="uq_activity_reactions_user_activity_reaction",
        ),
    )


class ActivityRating(Base):
    __tablename__ = "activity_ratings"

    id: Mapped[str] = id_column()
    activity_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("activities.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at = created_at_column()

    __table_args__ = (
        sa.UniqueConstraint("user_id", "activity_id", name="uq_activity_ratings_user_activity"),
    )
