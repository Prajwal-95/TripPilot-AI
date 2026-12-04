"""Pydantic schemas for Group Polls & Activity Voting."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator


class PollCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=500)
    options: list[str] = Field(min_length=2, max_length=8)
    allow_multiple: bool = False

    @field_validator("question")
    @classmethod
    def _question_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Question cannot be blank")
        return v.strip()

    @field_validator("options")
    @classmethod
    def _options_valid(cls, v: list[str]) -> list[str]:
        cleaned = [o.strip() for o in v]
        if any(not o for o in cleaned):
            raise ValueError("Options cannot be blank")
        if len(cleaned) < 2 or len(cleaned) > 8:
            raise ValueError("A poll needs between 2 and 8 options")
        return cleaned


class PollVoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    option_id: str


class ActivityVoteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    vote: int = Field(ge=-1, le=1)


class PollOptionOut(BaseModel):
    id: str
    option_text: str
    position: int
    vote_count: int
    percentage: float
    voter_names: list[str] = Field(default_factory=list)
    voted_by_me: bool = False


class PollOut(BaseModel):
    id: str
    trip_id: str
    created_by_id: str
    created_by_name: str
    question: str
    allow_multiple: bool
    is_closed: bool
    created_at: str
    total_votes: int
    current_user_option_ids: list[str] = Field(default_factory=list)
    options: list[PollOptionOut] = Field(default_factory=list)


class ActivityVoteSummary(BaseModel):
    activity_id: str
    upvotes: int
    downvotes: int
    score: int
    user_vote: int