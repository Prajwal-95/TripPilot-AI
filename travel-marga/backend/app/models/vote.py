"""Democratic activity voting (+1 / -1)."""

from __future__ import annotations
from sqlalchemy import Uuid

import sqlalchemy as sa
from sqlalchemy import BigInteger, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    id_column,
    updated_at_column,
)


class Vote(Base):
    __tablename__ = "activity_votes"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("trips.id", ondelete="CASCADE"), index=True, nullable=False
    )
    activity_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("activities.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    value: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at = created_at_column()
    updated_at = updated_at_column()

    __table_args__ = (
        sa.UniqueConstraint("activity_id", "user_id", name="uq_votes_activity_user"),
        sa.CheckConstraint("value IN (1, -1)", name="ck_vote_value"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Vote {self.id} activity={self.activity_id} user={self.user_id} value={self.value}>"