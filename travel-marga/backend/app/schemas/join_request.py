"""Join request schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class JoinRequestCreate(BaseModel):
    """Request body for POST /trips/join-requests."""

    model_config = ConfigDict(extra="forbid")

    invite_code: str = Field(..., min_length=16, max_length=128)


class JoinRequestAction(BaseModel):
    """Request body for PATCH /trips/{trip_id}/join-requests/{request_id}."""

    model_config = ConfigDict(extra="forbid")

    action: Literal["approve", "reject"]


class JoinRequestResponse(BaseModel):
    """Full join request representation."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    user_id: str
    invite_id: str
    status: str
    created_at: str
    updated_at: str


class JoinRequestList(BaseModel):
    """List wrapper matching existing schema patterns."""

    model_config = ConfigDict(extra="forbid")

    items: list[JoinRequestResponse] = Field(default_factory=list)
    total: int = 0