"""Document vault schemas."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict


class DocumentVaultCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_type: str = "other"
    title: str
    document_number: str | None = None
    file_url: str
    file_size_bytes: int | None = None
    mime_type: str = "application/pdf"
    is_shared_with_trip: bool = False
    expires_at: str | None = None
    notes: str | None = None


class DocumentVaultResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    user_id: str
    document_type: str
    title: str
    document_number_masked: str | None = None
    file_url: str
    file_size_bytes: int | None = None
    mime_type: str
    is_shared_with_trip: bool
    expires_at: str | None = None
    notes: str | None = None
    created_at: str
    updated_at: str


class DocumentVaultUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)

    document_type: str | None = None
    title: str | None = None
    document_number: str | None = None
    file_url: str | None = None
    file_size_bytes: int | None = None
    mime_type: str | None = None
    is_shared_with_trip: bool | None = None
    expires_at: str | None = None
    notes: str | None = None