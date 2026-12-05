"""Trip request/response schemas."""

from __future__ import annotations

from datetime import date
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Preferences(BaseModel):
    model_config = ConfigDict(extra="allow")

    dietary: list[str] = Field(default_factory=list)
    budget_level: str = Field(default="moderate")
    pace: str = Field(default="moderate")
    interests: list[str] = Field(default_factory=list)
    avoid: list[str] = Field(default_factory=list)

    @field_validator("budget_level")
    @classmethod
    def _valid_budget_level(cls, v: str) -> str:
        if v not in {"low", "moderate", "high"}:
            raise ValueError("budget_level must be one of low, moderate, high")
        return v

    @field_validator("pace")
    @classmethod
    def _valid_pace(cls, v: str) -> str:
        if v not in {"relaxed", "moderate", "fast"}:
            raise ValueError("pace must be one of relaxed, moderate, fast")
        return v


class CreateTripRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str
    destination: str
    start_date: date
    end_date: date
    travelers: int = 1
    budget_minor: int = Field(default=100000, gt=0)
    currency: str = "USD"
    preferences: Preferences = Field(default_factory=Preferences)
    # Mirrored into ``preferences`` by the handler so older clients that send a
    # top-level cap still work. Without this field ``extra="forbid"`` rejects the
    # request with a 422.
    max_places_per_day: int | None = Field(default=None, ge=1, le=8)

    @field_validator("end_date")
    @classmethod
    def _validate_dates(cls, end: date, info: Any) -> date:
        start = info.data.get("start_date")
        if start is not None and end < start:
            raise ValueError("end_date must be on or after start_date")
        if start is not None and (end - start).days > 21:
            raise ValueError("trips cannot be longer than 21 days")
        return end

    @field_validator("budget_minor")
    @classmethod
    def _validate_budget(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("budget_minor must be greater than 0")
        return v


class UpdateTripRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    title: str | None = None
    destination: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    travelers: int | None = None
    budget_minor: int | None = None
    currency: str | None = None
    preferences: Preferences | None = None


class TripResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    title: str
    destination: str
    start_date: date
    end_date: date
    travelers: int
    budget_minor: int
    currency: str
    preferences: dict[str, Any]
    created_at: str
    updated_at: str


class TripListResponse(BaseModel):
    """Enhanced trip listing with member count and caller role."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    title: str
    destination: str
    start_date: date
    end_date: date
    travelers: int
    budget_minor: int
    currency: str
    preferences: dict[str, Any]
    member_count: int = 0
    caller_role: str | None = None
    created_at: str
    updated_at: str


class TripPageResponse(BaseModel):
    """Paginated wrapper for trip listing."""

    items: list[TripListResponse]
    total: int
    page: int
    per_page: int
