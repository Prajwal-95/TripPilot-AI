"""Trip quests and scavenger hunt challenges (Suite 6: Gamification).

Members can complete themed quests with point rewards and photo verification.
"""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import datetime

from sqlalchemy import String, Text, Integer, Boolean, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    fk_column,
    id_column,
    ts_nullable_column,
)


class TripQuest(Base):
    """A quest or scavenger hunt challenge for a trip."""

    __tablename__ = "trip_quests"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    points: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    completed_by: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    completed_at: Mapped[datetime | None] = ts_nullable_column()
    verification_photo_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("trip_photos.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at = created_at_column()

    def __repr__(self) -> str:
        return f"<TripQuest {self.id} {self.title!r}>"