"""Shared trip journal models."""

from __future__ import annotations
from sqlalchemy import Uuid

import sqlalchemy as sa
from sqlalchemy import Boolean, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    id_column,
    updated_at_column,
)


class JournalEntry(Base):
    __tablename__ = "journal_entries"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("trips.id", ondelete="CASCADE"), index=True, nullable=False
    )
    author_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), sa.ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    day_number: Mapped[int | None] = mapped_column(sa.Integer, nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    content_md: Mapped[str] = mapped_column(Text, nullable=False, default="")
    location_tag: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    photo_urls: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    is_public_story: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    share_slug: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True, index=True)
    created_at = created_at_column()
    updated_at = updated_at_column()
