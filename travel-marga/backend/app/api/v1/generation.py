"""AI generation API endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.models.members import MemberRole
from app.models.users import User
from app.services.generation_service import GenerationService

router = APIRouter()


class GenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=2000)


def _serialize(job: Any) -> dict[str, Any]:
    return {
        "id": job.id,
        "trip_id": job.trip_id,
        "requested_by": job.requested_by,
        "status": job.status.value if hasattr(job.status, "value") else str(job.status),
        "attempts": job.attempts,
        "error": job.error,
        "result_version_id": job.result_version_id,
        "created_at": job.created_at.isoformat() if job.created_at else "",
    }


@router.post(
    "/trips/{trip_id}/generate",
    summary="Trigger AI itinerary generation for a trip",
    status_code=202,
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def trigger_generation(
    trip_id: str,
    body: GenerateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = GenerationService(db)
    try:
        job = await svc.create_job(trip_id, user.id, body.prompt)
        await db.commit()
        # Poll immediately so the response includes the result
        job = await svc.poll_job(job.id)
        await db.commit()
        return _serialize(job)
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get(
    "/generations/{job_id}",
    summary="Get generation job status",
)
async def get_generation(
    job_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = GenerationService(db)
    try:
        job = await svc.poll_job(job_id)
        await db.commit()
        return _serialize(job)
    except NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post(
    "/generations/{job_id}/apply",
    summary="Apply a completed generation job to the trip",
)
async def apply_generation(
    job_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = GenerationService(db)
    try:
        version = await svc.apply_job(job_id)
        await db.commit()
        return version
    except (NotFoundError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post(
    "/generations/{job_id}/retry",
    summary="Retry a failed generation job",
)
async def retry_generation(
    job_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = GenerationService(db)
    try:
        job = await svc.retry_job(job_id)
        await db.commit()
        return _serialize(job)
    except (NotFoundError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc