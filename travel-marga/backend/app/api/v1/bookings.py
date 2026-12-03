"""Travel booking API: /api/v1/trips/{trip_id}/bookings/*"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.core.errors import NotFoundError, ValidationError
from app.models.members import MemberRole
from app.models.users import User
from app.schemas.booking import (
    BookingCreateRequest,
    BookingResponse,
    BookingUpdateRequest,
    ParseBookingRequest,
    ParsedBookingPreview,
)
from app.services.booking_parser_service import BookingParserService
from app.services.booking_service import BookingService

router = APIRouter()


def _booking_to_response(booking: Any) -> dict[str, Any]:
    return {
        "id": booking.id,
        "trip_id": booking.trip_id,
        "created_by": booking.created_by,
        "booking_type": booking.booking_type.value if hasattr(booking.booking_type, "value") else booking.booking_type,
        "provider_name": booking.provider_name,
        "confirmation_code": booking.confirmation_code,
        "status": booking.status.value if hasattr(booking.status, "value") else booking.status,
        "title": booking.title,
        "start_time": booking.start_time.isoformat() if booking.start_time else "",
        "end_time": booking.end_time.isoformat() if booking.end_time else None,
        "location_start": booking.location_start,
        "location_end": booking.location_end,
        "details": booking.details,
        "cost": float(booking.cost) if booking.cost is not None else None,
        "currency": booking.currency,
        "notes": booking.notes,
        "created_at": booking.created_at.isoformat() if booking.created_at else "",
        "updated_at": booking.updated_at.isoformat() if booking.updated_at else "",
    }


@router.get(
    "/{trip_id}/bookings",
    response_model=dict[str, Any],
    summary="List bookings for a trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_bookings(
    trip_id: str,
    include_deleted: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BookingService(db)
    bookings = await svc.list_bookings(
        trip_id=trip_id, user_id=user.id, include_deleted=include_deleted
    )
    return {
        "items": [_booking_to_response(b) for b in bookings],
        "count": len(bookings),
    }


@router.post(
    "/{trip_id}/bookings",
    response_model=dict[str, Any],
    status_code=201,
    summary="Create a new booking",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def create_booking(
    trip_id: str,
    body: BookingCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BookingService(db)
    booking = await svc.create_booking(
        trip_id=trip_id,
        user_id=user.id,
        **body.model_dump(),
    )
    return _booking_to_response(booking)


@router.get(
    "/{trip_id}/bookings/{booking_id}",
    response_model=dict[str, Any],
    summary="Get a single booking",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_booking(
    trip_id: str,
    booking_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BookingService(db)
    booking = await svc.get_booking(
        booking_id=booking_id, trip_id=trip_id, user_id=user.id
    )
    return _booking_to_response(booking)


@router.patch(
    "/{trip_id}/bookings/{booking_id}",
    response_model=dict[str, Any],
    summary="Update a booking",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def update_booking(
    trip_id: str,
    booking_id: str,
    body: BookingUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BookingService(db)
    booking = await svc.update_booking(
        booking_id=booking_id,
        trip_id=trip_id,
        user_id=user.id,
        **body.model_dump(exclude_none=True),
    )
    return _booking_to_response(booking)


@router.delete(
    "/{trip_id}/bookings/{booking_id}",
    response_model=dict[str, Any],
    summary="Delete a booking (soft delete)",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def delete_booking(
    trip_id: str,
    booking_id: str,
    hard: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = BookingService(db)
    if hard:
        await svc.hard_delete_booking(booking_id=booking_id, trip_id=trip_id, user_id=user.id)
    else:
        await svc.delete_booking(booking_id=booking_id, trip_id=trip_id, user_id=user.id)
    return {"ok": True, "deleted": True, "hard": hard}


@router.post(
    "/{trip_id}/bookings/parse",
    response_model=dict[str, Any],
    summary="Parse raw booking text with AI",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def parse_booking(
    trip_id: str,
    body: ParseBookingRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    parser = BookingParserService()
    try:
        preview = await parser.parse(body.raw_text)
    except ValidationError as exc:
        raise exc
    return {"preview": preview.model_dump()}