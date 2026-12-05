"""AI generation jobs (queued -> running -> succeeded/failed)."""

from __future__ import annotations
from sqlalchemy import Uuid

from enum import StrEnum
from typing import Any

from sqlalchemy import JSON, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    enum_type,
    fk_column,
    id_column,
    ts_column,
)


class GenerationJobStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    SUCCEEDED = "succeeded"
    FAILED = "failed"


class GenerationJob(Base):
    __tablename__ = "generation_jobs"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    requested_by: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    status: Mapped[GenerationJobStatus] = mapped_column(
        enum_type(GenerationJobStatus), nullable=False, default=GenerationJobStatus.QUEUED
    )
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_version_id: Mapped[str | None] = mapped_column(Uuid(as_uuid=False), nullable=True)
    meta: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at = ts_column()
