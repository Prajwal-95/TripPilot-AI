"""User profile routes: /api/v1/users/*."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.users import User
from app.schemas.user import UserProfileOut, UserProfileUpdate
from app.services.user_service import UserService

router = APIRouter()


@router.get("/users/me", response_model=UserProfileOut, summary="Current user profile")
async def get_me(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = UserService(db)
    trip_count = await svc.count_trips(user.id)
    return {
        "id": user.id,
        "email": user.email,
        "display_name": user.display_name,
        "avatar_url": user.avatar_url,
        "bio": user.bio,
        "preferred_currency": user.preferred_currency,
        "timezone": user.timezone,
        "trip_count": trip_count,
        "created_at": user.created_at.isoformat() if user.created_at else "",
        "updated_at": user.updated_at.isoformat() if user.updated_at else "",
    }


@router.patch("/users/me", response_model=UserProfileOut, summary="Update profile")
async def patch_me(
    body: UserProfileUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = UserService(db)
    payload = body.model_dump(exclude_unset=True)
    updated = await svc.update_profile(user, payload)
    trip_count = await svc.count_trips(user.id)
    await db.commit()
    return {
        "id": updated.id,
        "email": updated.email,
        "display_name": updated.display_name,
        "avatar_url": updated.avatar_url,
        "bio": updated.bio,
        "preferred_currency": updated.preferred_currency,
        "timezone": updated.timezone,
        "trip_count": trip_count,
        "created_at": updated.created_at.isoformat() if updated.created_at else "",
        "updated_at": updated.updated_at.isoformat() if updated.updated_at else "",
    }


@router.delete("/users/me", status_code=204,
    response_model=None, summary="Deactivate account")
async def delete_me(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    svc = UserService(db)
    await svc.deactivate(user)
    await db.commit()
    return Response(status_code=204)