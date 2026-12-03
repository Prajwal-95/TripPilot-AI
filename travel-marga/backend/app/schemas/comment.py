"""Comment + reaction request/response schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class CommentCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_type: str = Field(min_length=1, max_length=16)
    target_id: str
    content: str = Field(min_length=1, max_length=1000)


class CommentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    user_id: str
    target_type: str
    target_id: str
    content: str
    created_at: str
    updated_at: str
    user: dict[str, Any] | None = None


class ReactionToggleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_type: str = Field(min_length=1, max_length=16)
    target_id: str
    emoji: str = Field(min_length=1, max_length=32)


class ReactionToggleResponse(BaseModel):
    action: str  # "added" | "removed"
    emoji: str
    target_type: str
    target_id: str


class ReactionAggItem(BaseModel):
    emoji: str
    count: int
    user_ids: list[str] = Field(default_factory=list)


class ReactionAggResponse(BaseModel):
    target_type: str
    target_id: str
    reactions: list[ReactionAggItem] = Field(default_factory=list)