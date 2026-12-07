"""Pydantic schemas for the privacy-first friend connection system."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class FriendRequestRespond(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["accepted", "declined"]


class FriendRequestResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    requester_id: str
    addressee_id: str
    status: Literal["pending", "accepted", "declined"]
    created_at: str
    updated_at: str


class FriendshipStatusResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    friendship_id: str | None
    status: Literal["pending", "accepted", "declined"] | None
    is_friend: bool


class FriendCard(BaseModel):
    """A friend / request counterparty — safe fields only (never email/phone)."""

    model_config = ConfigDict(from_attributes=True)

    user_id: str
    display_name: str
    avatar_url: str | None = None
    home_city: str | None = None
    travel_styles: list[str] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    friendship_id: str | None = None
    status: Literal["pending", "accepted", "declined"] | None = None


class FriendListResponse(BaseModel):
    friends: list[FriendCard] = Field(default_factory=list)
    incoming_requests: list[FriendCard] = Field(default_factory=list)
    outgoing_requests: list[FriendCard] = Field(default_factory=list)


class DirectMessageCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body: str = Field(min_length=1, max_length=5000)


class DirectMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    sender_id: str
    recipient_id: str
    sender_name: str
    sender_avatar_url: str | None = None
    body: str
    created_at: str


class DirectMessageListResponse(BaseModel):
    messages: list[DirectMessageResponse] = Field(default_factory=list)


class ProfilePrivacyResponse(BaseModel):
    """Public profile card returned by GET /profiles/{user_id} — never email/phone."""

    user_id: str
    display_name: str
    avatar_url: str | None = None
    is_friend: bool = False
    friendship_status: Literal["pending", "accepted", "declined"] | None = None
    friendship_id: str | None = None
    profile_locked: bool = True
    # Only present when profile_locked is False (self or accepted friends).
    bio: str | None = None
    home_city: str | None = None
    gender: str | None = None
    travel_styles: list[str] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    trust_badges: dict[str, bool] = Field(default_factory=dict)
    completed_trips_count: int = 0
    hosted_trips_count: int = 0

    @classmethod
    def from_row(cls, row: dict[str, Any], locked: bool) -> "ProfilePrivacyResponse":
        data = {
            "user_id": row["user_id"],
            "display_name": row["display_name"],
            "avatar_url": row.get("avatar_url"),
            "is_friend": row.get("is_friend", False),
            "friendship_status": row.get("friendship_status"),
            "friendship_id": row.get("friendship_id"),
            "profile_locked": locked,
        }
        if not locked:
            data.update(
                {
                    "bio": row.get("bio"),
                    "home_city": row.get("home_city"),
                    "gender": row.get("gender"),
                    "travel_styles": list(row.get("travel_styles") or []),
                    "languages": list(row.get("languages") or []),
                    "trust_badges": row.get("trust_badges") or {},
                    "completed_trips_count": int(row.get("completed_trips_count") or 0),
                    "hosted_trips_count": int(row.get("hosted_trips_count") or 0),
                }
            )
        return cls(**data)
