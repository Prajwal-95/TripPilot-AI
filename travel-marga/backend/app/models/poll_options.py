"""Poll options for trip polls (Suite 6: Gamification)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import String, JSON, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    fk_column,
    id_column,
)


class TripPollOption(Base):
    """An option in a trip poll."""

    __tablename__ = "trip_poll_options"

    id: Mapped[str] = id_column()
    poll_id: Mapped[str] = fk_column("trip_polls.id")
    text: Mapped[str] = mapped_column(String(200), nullable=False)
    voted_user_ids: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    poll_metadata: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=True, default=dict)
    created_at = created_at_column()

    @property
    def vote_count(self) -> int:
        """Return the number of votes for this option."""
        return len(self.voted_user_ids)

    def has_voted(self, user_id: str) -> bool:
        """Check if a user has already voted for this option."""
        return user_id in self.voted_user_ids

    def add_vote(self, user_id: str) -> None:
        """Add a vote from a user."""
        if user_id not in self.voted_user_ids:
            self.voted_user_ids.append(user_id)

    def remove_vote(self, user_id: str) -> None:
        """Remove a vote from a user."""
        if user_id in self.voted_user_ids:
            self.voted_user_ids.remove(user_id)

    def __repr__(self) -> str:
        return f"<TripPollOption {self.id} {self.text!r}>"
