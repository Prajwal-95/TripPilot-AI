"""Trip export routes: /api/v1/trips/{trip_id}/export/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.export_service import ExportService

router = APIRouter()


@router.get(
    "/{trip_id}/export/json",
    summary="Export trip data as JSON",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def export_trip_json(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = ExportService(db)
    data = await svc.export_trip_json(trip_id, user.id)
    await db.commit()
    return data


@router.get(
    "/{trip_id}/export/csv",
    summary="Export trip data as CSV",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def export_trip_csv(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = ExportService(db)
    csv_data = await svc.export_trip_csv(trip_id, user.id)
    await db.commit()
    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={
            "Content-Disposition": f"attachment; filename=trip_{trip_id}_export.csv",
        },
    )