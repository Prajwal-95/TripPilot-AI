"""Poll schemas."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class PollCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(..., min_length=1)
    options: list[str] = Field(default_factory=list)


class PollVote(BaseModel):
    model_config = ConfigDict(extra="forbid")

    option_id: str = Field(..., min_length=1)
