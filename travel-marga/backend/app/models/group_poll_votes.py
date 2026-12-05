"""A single user's vote on a :class:`GroupPollOption`."""

from __future__ import annotations
from sqlalchemy import Uuid

from sqlalchemy import String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, fk_column, id_column, ts_column


class GroupPollVote(Base):
    __tablename__ = "group_poll_votes"

    id: Mapped[str] = id_column()
    poll_id: Mapped[str] = fk_column("group_polls.id")
    option_id: Mapped[str] = fk_column("group_poll_options.id")
    user_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    user_name: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at = ts_column()

    __table_args__ = (
        UniqueConstraint("poll_id", "option_id", "user_id", name="uq_group_poll_vote_poll_option_user"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<GroupPollVote {self.user_id} {self.option_id}>"