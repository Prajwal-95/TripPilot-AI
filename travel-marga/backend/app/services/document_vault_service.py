"""Document vault service."""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationError
from app.models.document_vault import DocumentVault
from app.models.trips import Trip


def _parse_date(value: str | None) -> date | None:
    if value is None:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise ValidationError(f"Invalid date '{value}', expected YYYY-MM-DD") from exc


def _mask_document_number(value: str | None) -> str | None:
    if not value:
        return None
    value = value.strip()
    if len(value) <= 4:
        return "*" * len(value)
    return "*" * (len(value) - 4) + value[-4:]


class DocumentVaultService:
    """CRUD operations for trip document vault."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def _verify_trip_access(self, trip_id: str) -> None:
        trip = await self.session.get(Trip, trip_id)
        if trip is None:
            raise NotFoundError("Trip not found")

    async def list_documents(
        self, *, trip_id: str, user_id: str, shared_only: bool = False
    ) -> list[DocumentVault]:
        await self._verify_trip_access(trip_id)
        stmt = select(DocumentVault).where(DocumentVault.trip_id == trip_id)
        if shared_only:
            stmt = stmt.where(DocumentVault.is_shared_with_trip == True)
        stmt = stmt.order_by(DocumentVault.created_at)
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_document(
        self, *, document_id: str, trip_id: str
    ) -> DocumentVault:
        document = await self.session.get(DocumentVault, document_id)
        if document is None or document.trip_id != trip_id:
            raise NotFoundError("Document not found")
        return document

    async def create_document(
        self,
        *,
        trip_id: str,
        user_id: str,
        document_type: str = "other",
        title: str,
        document_number: str | None = None,
        file_url: str,
        file_size_bytes: int | None = None,
        mime_type: str = "application/pdf",
        is_shared_with_trip: bool = False,
        expires_at: str | None = None,
        notes: str | None = None,
    ) -> DocumentVault:
        await self._verify_trip_access(trip_id)
        document = DocumentVault(
            trip_id=trip_id,
            user_id=user_id,
            document_type=document_type,
            title=title,
            document_number_masked=_mask_document_number(document_number),
            file_url=file_url,
            file_size_bytes=file_size_bytes,
            mime_type=mime_type,
            is_shared_with_trip=is_shared_with_trip,
            expires_at=_parse_date(expires_at),
            notes=notes,
        )
        self.session.add(document)
        await self.session.flush()
        await self.session.refresh(document)
        return document

    async def update_document(
        self,
        *,
        document_id: str,
        trip_id: str,
        document_type: str | None = None,
        title: str | None = None,
        document_number: str | None = None,
        file_url: str | None = None,
        file_size_bytes: int | None = None,
        mime_type: str | None = None,
        is_shared_with_trip: bool | None = None,
        expires_at: str | None = None,
        notes: str | None = None,
    ) -> DocumentVault:
        document = await self.get_document(document_id=document_id, trip_id=trip_id)
        if document_type is not None:
            document.document_type = document_type
        if title is not None:
            document.title = title
        if document_number is not None:
            document.document_number_masked = _mask_document_number(document_number)
        if file_url is not None:
            document.file_url = file_url
        if file_size_bytes is not None:
            document.file_size_bytes = file_size_bytes
        if mime_type is not None:
            document.mime_type = mime_type
        if is_shared_with_trip is not None:
            document.is_shared_with_trip = is_shared_with_trip
        if expires_at is not None:
            document.expires_at = _parse_date(expires_at)
        if notes is not None:
            document.notes = notes
        await self.session.flush()
        await self.session.refresh(document)
        return document

    async def delete_document(self, *, document_id: str, trip_id: str) -> None:
        document = await self.get_document(document_id=document_id, trip_id=trip_id)
        await self.session.delete(document)
        await self.session.flush()