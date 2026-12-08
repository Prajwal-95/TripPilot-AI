"""Pydantic schemas for the private follow-request system.

Never exposes email/phone — safe identity fields only.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class FollowRequestResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    follower_id: str
    following_id: str
    status: Literal["pending", "accepted", "declined"]
    created_at: str
    updated_at: str


class FollowRespond(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["accepted", "declined"]


class FollowCard(BaseModel):
    """A follower / followee / requester — safe fields only (never email/phone)."""

    model_config = ConfigDict(from_attributes=True)

    user_id: str
    display_name: str
    avatar_url: str | None = None
    home_city: str | None = None
    follow_id: str | None = None
    status: Literal["pending", "accepted", "declined"] | None = None


class FollowMeResponse(BaseModel):
    """Strictly owner-only: my followers/following/pending requests.

    Followers and following lists are private to ``current_user`` and are
    never returned for any other user.
    """

    followers_count: int = 0
    following_count: int = 0
    followers: list[FollowCard] = Field(default_factory=list)
    following: list[FollowCard] = Field(default_factory=list)
    pending_requests: list[FollowCard] = Field(default_factory=list)

    @classmethod
    def from_rows(cls, rows: dict[str, Any]) -> "FollowMeResponse":
        return cls(
            followers_count=int(rows.get("followers_count") or 0),
            following_count=int(rows.get("following_count") or 0),
            followers=list(rows.get("followers") or []),
            following=list(rows.get("following") or []),
            pending_requests=list(rows.get("pending_requests") or []),
        )
