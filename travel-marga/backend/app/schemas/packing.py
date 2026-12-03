"""Packing checklist schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class PackingItemCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    category: str = Field(default="General", max_length=64)
    quantity: int = Field(default=1, ge=1)
    assigned_to: str | None = None


class PackingItemBulkCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[PackingItemCreateRequest] = Field(min_length=1, max_length=100)


class PackingItemUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    name: str | None = Field(default=None, min_length=1, max_length=200)
    category: str | None = Field(default=None, max_length=64)
    quantity: int | None = Field(default=None, ge=1)
    assigned_to: str | None = None
    is_packed: bool | None = None


class PackingItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    name: str
    category: str
    quantity: int
    assigned_to: str | None = None
    is_packed: bool
    packed_by: str | None = None
    packed_at: str | None = None
    created_by: str
    created_at: str
    updated_at: str
    creator: dict[str, Any] | None = None


class PackingSummaryResponse(BaseModel):
    trip_id: str
    total_items: int = 0
    packed_items: int = 0
    completion_pct: float = 0.0
    by_category: dict[str, dict[str, int]] = Field(default_factory=dict)