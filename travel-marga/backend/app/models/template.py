"""Trip templates models."""

from __future__ import annotations
from sqlalchemy import Uuid

import sqlalchemy as sa
from sqlalchemy import Boolean, Integer, JSON, String, BigInteger
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    id_column,
    updated_at_column,
)


class TripTemplate(Base):
    __tablename__ = "trip_templates"

    id: Mapped[str] = id_column()
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    destination: Mapped[str] = mapped_column(String(200), nullable=False)
    duration_days: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    season: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    tags: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    estimated_cost_inr: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    estimated_cost_usd: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    source_trip_id: Mapped[str | None] = mapped_column(Uuid(as_uuid=False), nullable=True)
    creator_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    fork_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_featured: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at = created_at_column()
    updated_at = updated_at_column()
