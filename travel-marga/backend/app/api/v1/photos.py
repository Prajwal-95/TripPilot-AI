"""Trip photo vault & upload endpoints (Suite 5).

Uploads are validated by magic bytes (not extension), size-capped, and the
filename is sanitized before it is ever stored or reflected back.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.config import settings
from app.core.database import get_db
from app.core.logging import get_logger
from app.core.upload_security import UploadSecurityError, validate_upload
from app.models.members import MemberRole
from app.models.users import User
from app.models.trip_photos import TripPhoto

logger = get_logger(__name__)

router = APIRouter()


@router.post(
    "/{trip_id}/photos",
    response_model=dict[str, Any],
    summary="Upload a trip photo",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
    status_code=201,
)
async def upload_photo(
    trip_id: str,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    content = await file.read()
    try:
        upload = validate_upload(content, file.filename)
    except UploadSecurityError as exc:
        logger.warning(
            "upload_rejected user_id=%s trip_id=%s filename=%s reason=%s",
            user.id,
            trip_id,
            file.filename,
            exc,
        )
        raise HTTPException(status_code=400, detail=str(exc))

    # NOTE: In production, persist `upload.content` to object storage outside the
    # web execution path and return a signed URL.  Here we record metadata only.
    photo = TripPhoto(
        trip_id=trip_id,
        user_id=user.id,
        photo_url=f"https://cdn.travel-marga.ai/photos/{trip_id}/{upload.filename}",
        caption=upload.filename,
    )
    db.add(photo)
    await db.flush()
    await db.commit()
    await db.refresh(photo)
    return {
        "id": photo.id,
        "trip_id": photo.trip_id,
        "photo_url": photo.photo_url,
        "caption": photo.caption,
        "mime_type": upload.mime_type,
        "size": upload.size,
        "created_at": photo.created_at.isoformat() if photo.created_at else None,
    }
