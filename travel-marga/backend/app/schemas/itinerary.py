"""Itinerary schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ActivityCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    category: str = "sightseeing"
    start_time: str = "09:00"
    duration_min: int = 60
    estimated_cost_minor: int = 0
    location_name: str = ""
    lat: float | None = None
    lng: float | None = None
    location_unverified: bool = False
    notes: str = ""
    priority: str = "flexible"


class ActivityUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int
    name: str | None = None
    category: str | None = None
    start_time: str | None = None
    duration_min: int | None = None
    estimated_cost_minor: int | None = None
    location_name: str | None = None
    lat: float | None = None
    lng: float | None = None
    location_unverified: bool | None = None
    notes: str | None = None
    priority: str | None = None


class ActivityMoveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day_id: str
    position: int


class DayCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: str
    theme: str = ""


class DayUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int
    theme: str | None = None
    date: str | None = None


class DayReorderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int
    ordered_ids: list[str] = Field(min_length=1)


class AuditEntryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str | None
    user_id: str | None
    action: str
    entity_type: str
    entity_id: str
    diff: dict[str, Any]
    created_at: str


class ActivityResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    day_id: str
    position: int
    name: str
    category: str
    start_time: str
    duration_min: int
    estimated_cost_minor: int
    location_name: str
    lat: float | None
    lng: float | None
    location_unverified: bool
    notes: str
    priority: str = "flexible"
    version: int
    created_at: str
    updated_at: str


class DayResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    itinerary_version_id: str
    date: str
    day_index: int
    theme: str
    version: int
    activities: list[ActivityResponse] = Field(default_factory=list)


class ItineraryVersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    version_number: int
    source: str
    is_current: bool
    generation_meta: dict[str, Any]
    created_at: str
    days: list[DayResponse] = Field(default_factory=list)


class ItineraryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    # A trip can exist before any itinerary has been generated. Allow a null
    # current_version so GET /itinerary returns 200 with an empty structure
    # instead of failing response validation with a 500.
    current_version: ItineraryVersionResponse | None = None
    versions: list[ItineraryVersionResponse] = Field(default_factory=list)


class RouteSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    total_distance_km: float
    total_duration_min: int
    estimated_cost_minor: int
    stops: list[dict[str, Any]] = Field(default_factory=list)
