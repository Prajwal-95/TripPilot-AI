"""Booking and AI parsing schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class BookingCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    booking_type: str  # "flight", "train", "lodging", "rental_cab"
    provider_name: str
    confirmation_code: str
    status: str = "confirmed"
    title: str
    start_time: str
    end_time: str | None = None
    location_start: str | None = None
    location_end: str | None = None
    details: dict[str, Any] | None = None
    cost: float | None = None
    currency: str = "INR"
    notes: str | None = None


class BookingUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    booking_type: str | None = None
    provider_name: str | None = None
    confirmation_code: str | None = None
    status: str | None = None
    title: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    location_start: str | None = None
    location_end: str | None = None
    details: dict[str, Any] | None = None
    cost: float | None = None
    currency: str | None = None
    notes: str | None = None


class BookingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    created_by: str
    booking_type: str
    provider_name: str
    confirmation_code: str
    status: str
    title: str
    start_time: str
    end_time: str | None = None
    location_start: str | None = None
    location_end: str | None = None
    details: dict[str, Any] | None = None
    cost: float | None = None
    currency: str
    notes: str | None = None
    created_at: str
    updated_at: str


class ParseBookingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    raw_text: str = Field(min_length=1, max_length=10000)
    auto_create_activity: bool = False


class ParsedBookingPreview(BaseModel):
    booking_type: str
    provider_name: str
    confirmation_code: str
    title: str
    start_time: str
    end_time: str | None = None
    location_start: str | None = None
    location_end: str | None = None
    details: dict[str, Any] | None = None
    cost: float | None = None
    currency: str = "INR"