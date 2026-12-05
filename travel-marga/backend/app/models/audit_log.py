"""Audit log: who did what to what, with a before/after diff."""

from __future__ import annotations
from sqlalchemy import Uuid

from typing import Any

from sqlalchemy import JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    id_column,
    ts_column,
)


class AuditLog(Base):
    __tablename__ = "audit_log"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str | None] = mapped_column(Uuid(as_uuid=False), index=True, nullable=True)
    user_id: Mapped[str | None] = mapped_column(Uuid(as_uuid=False), index=True, nullable=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    diff: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at = ts_column()
