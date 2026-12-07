"""Community chat and trip application schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class CommunityMessageCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=5000)
    message_type: Literal["text", "trip_invite"] = "text"
    trip_id: str | None = None  # Only set for trip_invite messages
    group_preference: Literal["ladies_only", "gents_only", "both"] = "both"


class CommunityMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    sender_id: str
    sender_name: str
    sender_avatar: str | None = None
    sender_avatar_url: str | None = None
    message_type: str
    content: str
    trip_id: str | None = None
    created_at: str
    updated_at: str


class CommunityInviteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    owner_id: str
    owner_name: str = ""
    title: str = ""
    destination: str = ""
    start_date: str = ""
    end_date: str = ""
    travelers: int = 1
    budget_minor: int = 0
    currency: str = "INR"
    group_preference: str = "both"
    custom_message: str = ""
    created_at: str


class TripApplicationCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    intro_message: str = Field(default="", max_length=1000)


class TripApplicationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    applicant_id: str
    applicant_name: str
    applicant_email: str
    intro_message: str
    status: str
    created_at: str
    updated_at: str
    applicant_profile: dict[str, Any] | None = None


class TripApplicationActionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["accepted", "declined"]
