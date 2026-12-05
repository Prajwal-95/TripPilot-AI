"""Pydantic schemas for Live Trip Mode & one-tap safety check-ins."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

STATUSES = ("reached_safely", "heading_next", "need_help")


class CheckinRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: str
    place_name: str | None = Field(default=None, max_length=300)
    note: str | None = Field(default=None, max_length=500)

    @field_validator("status")
    @classmethod
    def _status_valid(cls, v: str) -> str:
        if v not in STATUSES:
            raise ValueError("status must be 'reached_safely', 'heading_next' or 'need_help'")
        return v


class CabCardRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    place_name: str = Field(min_length=1, max_length=300)
    address: str = Field(default="", max_length=600)
    destination: str = Field(default="", max_length=200)

    @field_validator("place_name")
    @classmethod
    def _place_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("place_name cannot be blank")
        return v.strip()


class LocationPingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    current_time_iso: str = Field(min_length=1, max_length=64)
    day_number: int = Field(ge=1, le=60)
    accuracy_m: float | None = Field(default=None, ge=0)


class ReorganizeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    current_time_iso: str = Field(min_length=1, max_length=64)
    day_number: int = Field(ge=1, le=60)
    visited_activity_ids: list[str] = Field(default_factory=list)
    delay_minutes: int = Field(default=0, ge=0, le=1440)


class ApplyReorganizationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day_number: int = Field(ge=1, le=60)
    updated_today_activities: list[dict[str, Any]] = Field(default_factory=list)
    moved_to_tomorrow: list[dict[str, Any]] = Field(default_factory=list)


class MeetupPinRequest(BaseModel):
    """Pin (or update) the trip's active meetup point.

    The meetup time is supplied EITHER as an explicit ``meet_at_iso`` timestamp
    OR as a quick ``minutes_from_now`` preset (so setting a meetup is two taps
    on mobile). At least one is required.
    """

    model_config = ConfigDict(extra="forbid")

    place_name: str = Field(min_length=1, max_length=300)
    landmark_note: str | None = Field(default=None, max_length=500)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    meet_at_iso: str | None = Field(default=None, max_length=64)
    minutes_from_now: int | None = Field(default=None, ge=1, le=1440)

    @field_validator("place_name")
    @classmethod
    def _place_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("place_name cannot be blank")
        return v.strip()

    @field_validator("landmark_note")
    @classmethod
    def _note_strip(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip()
        return v or None

    @model_validator(mode="after")
    def _require_time(self) -> "MeetupPinRequest":
        if not self.meet_at_iso and self.minutes_from_now is None:
            raise ValueError("provide either 'meet_at_iso' or 'minutes_from_now'")
        return self