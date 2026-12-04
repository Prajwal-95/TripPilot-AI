"""Pydantic schemas for the AI Smart Packing List & Group Checklist."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator

PERSONAL_CATEGORIES = {"clothing", "electronics", "documents", "toiletries", "health", "essentials"}
GROUP_CATEGORIES = {"group_gear", "essentials"}
ALL_CATEGORIES = PERSONAL_CATEGORIES | GROUP_CATEGORIES


class PackingItemCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    item_name: str = Field(min_length=1, max_length=200)
    category: str = "essentials"
    quantity: int = Field(default=1, ge=1, le=99)
    scope: str = "personal"

    @field_validator("item_name")
    @classmethod
    def _name_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Item name cannot be blank")
        return v.strip()

    @field_validator("category")
    @classmethod
    def _category_valid(cls, v: str) -> str:
        if v not in ALL_CATEGORIES:
            raise ValueError(f"Unknown category '{v}'")
        return v

    @field_validator("scope")
    @classmethod
    def _scope_valid(cls, v: str) -> str:
        if v not in ("personal", "group"):
            raise ValueError("scope must be 'personal' or 'group'")
        return v


class PackingItemUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_packed: bool | None = None
    quantity: int | None = Field(default=None, ge=1, le=99)
    claim: bool | None = None


class PackingListOut(BaseModel):
    personal_items: list[dict] = Field(default_factory=list)
    group_items: list[dict] = Field(default_factory=list)