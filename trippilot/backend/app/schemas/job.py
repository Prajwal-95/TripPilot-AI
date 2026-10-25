"""Generation job schemas."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict


class JobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    requested_by: str
    status: str
    attempts: int
    error: str | None
    result_version_id: str | None
    created_at: str
