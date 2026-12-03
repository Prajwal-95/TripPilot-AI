"""Member and invite schemas."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class MemberResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    user_id: str
    role: str
    created_at: str


class MemberRoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: str


class InviteCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: str = "editor"
    expires_in_hours: int = Field(default=72, ge=1, le=24 * 30)
    max_uses: int | None = Field(default=None, ge=1, le=1000)


class AcceptInviteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=16, max_length=128)


class InviteAcceptResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    trip_id: str
    member_id: str
    role: str
