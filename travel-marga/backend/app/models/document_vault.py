"""Document vault model for travel identity & tickets (Aadhaar, Passport, etc.)."""

from __future__ import annotations

from datetime import date
from enum import StrEnum

from sqlalchemy import Boolean, Date, Enum, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    ts_column,
    updated_at_column,
)


class DocumentType(StrEnum):
    AADHAAR = "aadhaar"
    PASSPORT = "passport"
    VISA = "visa"
    DRIVING_LICENSE = "driving_license"
    TRAVEL_INSURANCE = "travel_insurance"
    TICKET_PDF = "ticket_pdf"
    OTHER = "other"


class DocumentVault(Base):
    """Document stored in trip vault."""

    __tablename__ = "document_vault"
    __table_args__ = (
        Index("ix_document_vault_trip_user", "trip_id", "user_id"),
    )

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    user_id: Mapped[str] = fk_column("users.id")
    document_type: Mapped[DocumentType] = mapped_column(
        Enum(DocumentType, name="document_type"), nullable=False, default=DocumentType.OTHER
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    document_number_masked: Mapped[str | None] = mapped_column(String(64), nullable=True)
    file_url: Mapped[str] = mapped_column(String(512), nullable=False)
    file_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    mime_type: Mapped[str] = mapped_column(String(128), nullable=False, default="application/pdf")
    is_shared_with_trip: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    expires_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at = ts_column()
    updated_at = updated_at_column()