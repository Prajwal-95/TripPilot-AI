"""Notification schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    trip_id: str | None = None
    event_type: str
    payload: dict[str, Any] = Field(default_factory=dict)
    is_read: bool = False
    created_at: str


class NotificationListResponse(BaseModel):
    items: list[NotificationResponse] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    per_page: int = 20