"""Sync log for offline-first delta sync engine (Suite 3: Offline Sync).

Tracks mutation operations for conflict resolution and offline reconciliation.
"""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import String, Integer, JSON, ForeignKey, DateTime
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    fk_column,
    id_column,
)


class SyncLog(Base):
    """A log entry for offline mutation tracking and sync reconciliation."""

    __tablename__ = "sync_logs"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    user_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    operation: Mapped[str] = mapped_column(String(50), nullable=False)  # create, update, delete
    entity_type: Mapped[str] = mapped_column(String(50), nullable=False)  # activity, expense, etc.
    entity_id: Mapped[str | None] = mapped_column(Uuid(as_uuid=False), nullable=True)
    client_timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    server_timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    version_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    conflict_resolution: Mapped[str | None] = mapped_column(String(100), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="applied")  # applied, conflict, pending
    created_at = created_at_column()

    def __repr__(self) -> str:
        return f"<SyncLog {self.id} {self.operation}:{self.entity_type}#{self.entity_id}>"