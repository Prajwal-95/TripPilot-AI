"""User profile routes: /api/v1/users/*."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, get_current_user
from app.core.database import get_db
from app.schemas.user import UserProfileOut, UserProfileUpdate
from app.services.user_service import UserService

router = APIRouter()


def _serialize(db_user: Any, trip_count: int) -> dict[str, Any]:
    """Build the UserProfileOut payload from a SQLAlchemy ``User`` row."""
    return {
        "id": db_user.id,
        "email": db_user.email,
        "display_name": db_user.display_name,
        "avatar_url": db_user.avatar_url,
        "bio": db_user.bio,
        "preferred_currency": db_user.preferred_currency,
        "timezone": db_user.timezone,
        "trip_count": trip_count,
        "created_at": db_user.created_at.isoformat() if db_user.created_at else "",
        "updated_at": db_user.updated_at.isoformat() if db_user.updated_at else "",
    }


@router.get("/users/me", response_model=UserProfileOut, summary="Current user profile")
async def get_me(
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = UserService(db)
    # The bearer token only carries id/email; load the full row so optional
    # profile fields (display_name, bio, ...) resolve to real values.
    db_user = await svc.get_by_id(user.id)
    trip_count = await svc.count_trips(db_user.id)
    return _serialize(db_user, trip_count)


@router.patch("/users/me", response_model=UserProfileOut, summary="Update profile")
async def patch_me(
    body: UserProfileUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = UserService(db)
    db_user = await svc.get_by_id(user.id)
    payload = body.model_dump(exclude_unset=True)
    updated = await svc.update_profile(db_user, payload)
    trip_count = await svc.count_trips(updated.id)
    await db.commit()
    return _serialize(updated, trip_count)


@router.delete("/users/me", status_code=204,
    response_model=None, summary="Deactivate account")
async def delete_me(
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = UserService(db)
    db_user = await svc.get_by_id(user.id)
    await svc.deactivate(db_user)
    await db.commit()
    return Response(status_code=204)