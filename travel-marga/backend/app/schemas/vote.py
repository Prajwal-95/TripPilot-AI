"""Activity vote request/response schemas."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class VoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: int = Field(ge=-1, le=1)


class VoteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    activity_id: str
    user_id: str
    value: int
    created_at: str
    updated_at: str


class VoteSummaryResponse(BaseModel):
    activity_id: str
    upvotes: int = 0
    downvotes: int = 0
    net_score: int = 0
    current_user_vote: int | None = None


class VoteLeaderboardItem(BaseModel):
    activity_id: str
    name: str
    net_score: int
    upvotes: int
    downvotes: int


class VoteLeaderboardResponse(BaseModel):
    trip_id: str
    items: list[VoteLeaderboardItem] = Field(default_factory=list)