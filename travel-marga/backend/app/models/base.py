"""Base model with UUID PK and timestamps.

UUIDs are stored as `String(36)` (dialect-agnostic) so the same models run on
both PostgreSQL and SQLite. Money is always `BigInteger` (integer minor units).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    """Declarative base for all models."""


def _uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(UTC)


def id_column() -> Mapped[str]:
    return mapped_column(String(36), primary_key=True, default=_uuid)


def created_at_column() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


def updated_at_column() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


def money_column() -> Mapped[int]:
    return mapped_column(BigInteger, nullable=False, default=0)


def ts_column() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


def ts_nullable_column() -> Mapped[datetime | None]:
    return mapped_column(DateTime(timezone=True), nullable=True)


def fk_column(name: str, nullable: bool = False) -> Mapped[str]:
    return mapped_column(
        String(36),
        ForeignKey(name, ondelete="CASCADE" if not nullable else "SET NULL"),
        index=True,
        nullable=nullable,
    )
