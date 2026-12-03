"""Emergency, Health & Safety Center routes: /api/v1/trips/{trip_id}/emergency/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.models.members import MemberRole, TripMember
from app.models.users import User
from app.schemas.emergency import (
    EmergencyDirectoryOut,
    EmergencyDirectoryUpdate,
    SafetyProfileCreateUpdate,
    SafetyProfileGroupCard,
    SafetyProfileOut,
)
from app.services.emergency_service import EmergencyService

router = APIRouter()


def _format_directory(d: Any) -> dict[str, Any]:
    return {
        "id": d.id,
        "trip_id": d.trip_id,
        "country_code": d.country_code,
        "police_number": d.police_number,
        "ambulance_number": d.ambulance_number,
        "fire_number": d.fire_number,
        "general_emergency": d.general_emergency,
        "nearest_hospital_name": d.nearest_hospital_name,
        "nearest_hospital_address": d.nearest_hospital_address,
        "nearest_hospital_phone": d.nearest_hospital_phone,
        "embassy_info": d.embassy_info,
        "notes": d.notes,
        "created_at": d.created_at.isoformat() if d.created_at else "",
        "updated_at": d.updated_at.isoformat() if d.updated_at else "",
    }


def _format_profile(p: Any) -> dict[str, Any]:
    return {
        "id": p.id,
        "trip_id": p.trip_id,
        "user_id": p.user_id,
        "blood_type": p.blood_type,
        "allergies": p.allergies,
        "medications": p.medications,
        "medical_conditions": p.medical_conditions,
        "emergency_contact_name": p.emergency_contact_name,
        "emergency_contact_relationship": p.emergency_contact_relationship,
        "emergency_contact_phone": p.emergency_contact_phone,
        "insurance_provider": p.insurance_provider,
        "insurance_policy_number": p.insurance_policy_number,
        "insurance_contact_phone": p.insurance_contact_phone,
        "is_shared_with_group": p.is_shared_with_group,
        "created_at": p.created_at.isoformat() if p.created_at else "",
        "updated_at": p.updated_at.isoformat() if p.updated_at else "",
    }


@router.get(
    "/{trip_id}/emergency/directory",
    response_model=EmergencyDirectoryOut,
    summary="Get or auto-create trip emergency directory",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_emergency_directory(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = EmergencyService(db)
    dir_rec = await svc.get_or_create_directory(trip_id)
    await db.commit()
    return _format_directory(dir_rec)


@router.patch(
    "/{trip_id}/emergency/directory",
    response_model=EmergencyDirectoryOut,
    summary="Update trip emergency directory",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def update_emergency_directory(
    trip_id: str,
    body: EmergencyDirectoryUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = EmergencyService(db)
    dir_rec = await svc.update_directory(trip_id, body)
    await db.commit()
    return _format_directory(dir_rec)


@router.get(
    "/{trip_id}/emergency/profiles/me",
    response_model=SafetyProfileOut,
    summary="Get caller's safety profile for trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_my_safety_profile(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = EmergencyService(db)
    profile = await svc.get_my_safety_profile(trip_id, user.id)
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Safety profile not found",
        )
    return _format_profile(profile)


@router.put(
    "/{trip_id}/emergency/profiles/me",
    response_model=SafetyProfileOut,
    summary="Upsert caller's safety profile for trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def upsert_my_safety_profile(
    trip_id: str,
    body: SafetyProfileCreateUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = EmergencyService(db)
    profile = await svc.upsert_safety_profile(trip_id, user.id, body)
    await db.commit()
    return _format_profile(profile)


@router.delete(
    "/{trip_id}/emergency/profiles/me",
    status_code=204,
    response_model=None,
    summary="Delete caller's safety profile for trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def delete_my_safety_profile(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = EmergencyService(db)
    await svc.delete_my_safety_profile(trip_id, user.id)
    await db.commit()
    return Response(status_code=204)


@router.get(
    "/{trip_id}/emergency/group-cards",
    response_model=list[SafetyProfileGroupCard],
    summary="List group safety cards for trip",
)
async def list_group_safety_cards(
    trip_id: str,
    member: TripMember = Depends(require_role(MemberRole.VIEWER)),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = EmergencyService(db)
    is_owner = member.role == MemberRole.OWNER
    cards = await svc.get_group_safety_cards(trip_id, user.id, is_owner)
    return cards