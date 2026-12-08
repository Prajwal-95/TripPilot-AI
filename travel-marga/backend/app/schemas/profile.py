"""Pydantic schemas for verified traveler profiles."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator

GENDERS = ("female", "male", "non_binary", "prefer_not_to_say")


class ProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, max_length=255)
    # Allow compressed data-URI avatars (data:image/...;base64,...) up to ~500 KB
    # so canvas-resized images save without a 422 validation error.
    avatar_url: str | None = Field(default=None, max_length=500_000)
    bio: str | None = Field(default=None, max_length=300)
    home_city: str | None = Field(default=None, max_length=255)
    gender: str | None = None
    travel_styles: list[str] | None = None
    languages: list[str] | None = None
    emergency_contact_name: str | None = Field(default=None, max_length=255)
    emergency_contact_phone: str | None = Field(default=None, max_length=64)

    @field_validator("gender")
    @classmethod
    def _gender_valid(cls, v: str | None) -> str | None:
        if v is not None and v not in GENDERS:
            raise ValueError("Invalid gender value")
        return v


class TrustBadges(BaseModel):
    email_verified: bool
    phone_verified: bool
    id_verified: bool


class TravelerProfileOut(BaseModel):
    user_id: str
    display_name: str
    avatar_url: str | None = None
    bio: str | None = None
    home_city: str | None = None
    gender: str | None = None
    travel_styles: list[str] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    emergency_contact_name: str | None = None
    emergency_contact_phone: str | None = None
    trust_badges: TrustBadges
    completed_trips_count: int = 0
    hosted_trips_count: int = 0
    followers_count: int = 0
    following_count: int = 0