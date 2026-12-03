"""User profile schemas."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class UserProfileUpdate(BaseModel):
    """PATCH /users/me — update profile fields."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=500)
    bio: str | None = Field(default=None, max_length=2000)
    preferred_currency: str | None = Field(default=None, min_length=3, max_length=3)
    timezone: str | None = Field(default=None, max_length=50)


class UserProfileOut(BaseModel):
    """GET /users/me — full profile with aggregate trip count."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    display_name: str
    avatar_url: str | None = None
    bio: str | None = None
    preferred_currency: str = "USD"
    timezone: str = "UTC"
    trip_count: int = 0
    created_at: str = ""
    updated_at: str = ""