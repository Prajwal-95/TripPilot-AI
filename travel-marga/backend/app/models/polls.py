"""Trip polls and voting (Suite 6: Gamification).

Group polls with live voting and decision wheel spinning.
"""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import datetime
from typing import Any

from sqlalchemy import String, Text, Boolean, JSON, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    fk_column,
    id_column,
)


class TripPoll(Base):
    """A group decision poll for a trip."""

    __tablename__ = "trip_polls"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    creator_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    question: Mapped[str] = mapped_column(String(500), nullable=False)
    is_closed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    poll_metadata: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=True, default=dict)
    created_at = created_at_column()

    def __repr__(self) -> str:
        return f"<TripPoll {self.id} {self.question!r}>"
