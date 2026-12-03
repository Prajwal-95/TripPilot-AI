"""Document vault API: /api/v1/trips/{trip_id}/vault/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.document_vault import (
    DocumentVaultCreateRequest,
    DocumentVaultResponse,
    DocumentVaultUpdateRequest,
)
from app.services.document_vault_service import DocumentVaultService

router = APIRouter()


def _document_to_response(document: Any) -> dict[str, Any]:
    return {
        "id": document.id,
        "trip_id": document.trip_id,
        "user_id": document.user_id,
        "document_type": document.document_type.value if hasattr(document.document_type, "value") else document.document_type,
        "title": document.title,
        "document_number_masked": document.document_number_masked,
        "file_url": document.file_url,
        "file_size_bytes": document.file_size_bytes,
        "mime_type": document.mime_type,
        "is_shared_with_trip": document.is_shared_with_trip,
        "expires_at": document.expires_at.isoformat() if document.expires_at else None,
        "notes": document.notes,
        "created_at": document.created_at.isoformat() if document.created_at else "",
        "updated_at": document.updated_at.isoformat() if document.updated_at else "",
    }


@router.get(
    "/{trip_id}/vault",
    response_model=dict[str, Any],
    summary="List documents in trip vault",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_documents(
    trip_id: str,
    shared_only: bool = False,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = DocumentVaultService(db)
    documents = await svc.list_documents(
        trip_id=trip_id, user_id=user.id, shared_only=shared_only
    )
    return {
        "items": [_document_to_response(d) for d in documents],
        "count": len(documents),
    }


@router.post(
    "/{trip_id}/vault",
    response_model=dict[str, Any],
    status_code=201,
    summary="Upload a document to trip vault",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def create_document(
    trip_id: str,
    body: DocumentVaultCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = DocumentVaultService(db)
    document = await svc.create_document(
        trip_id=trip_id,
        user_id=user.id,
        **body.model_dump(),
    )
    return _document_to_response(document)


@router.get(
    "/{trip_id}/vault/{document_id}",
    response_model=dict[str, Any],
    summary="Get a single document from trip vault",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_document(
    trip_id: str,
    document_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = DocumentVaultService(db)
    document = await svc.get_document(
        document_id=document_id, trip_id=trip_id
    )
    return _document_to_response(document)


@router.patch(
    "/{trip_id}/vault/{document_id}",
    response_model=dict[str, Any],
    summary="Update a document in trip vault",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def update_document(
    trip_id: str,
    document_id: str,
    body: DocumentVaultUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = DocumentVaultService(db)
    document = await svc.update_document(
        document_id=document_id,
        trip_id=trip_id,
        **body.model_dump(exclude_none=True),
    )
    return _document_to_response(document)


@router.delete(
    "/{trip_id}/vault/{document_id}",
    response_model=dict[str, Any],
    summary="Delete a document from trip vault",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def delete_document(
    trip_id: str,
    document_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = DocumentVaultService(db)
    await svc.delete_document(document_id=document_id, trip_id=trip_id)
    return {"ok": True, "deleted": True}