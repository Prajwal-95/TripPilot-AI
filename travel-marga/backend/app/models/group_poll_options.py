"""A single option of a :class:`GroupPoll`."""

from __future__ import annotations

from sqlalchemy import Integer, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, fk_column, id_column, ts_column


class GroupPollOption(Base):
    __tablename__ = "group_poll_options"

    id: Mapped[str] = id_column()
    poll_id: Mapped[str] = fk_column("group_polls.id")
    option_text: Mapped[str] = mapped_column(Text, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at = ts_column()

    def __repr__(self) -> str:  # pragma: no cover
        return f"<GroupPollOption {self.id} {self.option_text!r}>"