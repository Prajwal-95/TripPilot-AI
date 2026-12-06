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


def _serialize_from_token(user: CurrentUser, trip_count: int) -> dict[str, Any]:
    """Fallback profile built purely from the JWT (no public.users table)."""
    metadata = user.get("user_metadata") or {}
    if not isinstance(metadata, dict):
        metadata = {}
    return {
        "id": user.get("id") or user.get("user_id"),
        "email": user.get("email", ""),
        "display_name": user.get("display_name") or metadata.get("display_name") or metadata.get("full_name") or "",
        "avatar_url": user.get("avatar_url") or metadata.get("avatar_url"),
        "bio": metadata.get("bio"),
        "preferred_currency": "USD",
        "timezone": "UTC",
        "trip_count": trip_count,
        "created_at": "",
        "updated_at": "",
    }


@router.get("/users/me", response_model=UserProfileOut, summary="Current user profile")
async def get_me(
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = UserService(db)
    # The bearer token only carries id/email; load the full row so optional
    # profile fields (display_name, bio, ...) resolve to real values. When the
    # users table is absent (live Supabase), fall back to the JWT claims.
    trip_count = await svc.count_trips(user.id)
    db_user = await svc.get_by_id(user.id)
    if db_user is None:
        return _serialize_from_token(user, trip_count)
    return _serialize(db_user, trip_count)


@router.patch("/users/me", response_model=UserProfileOut, summary="Update profile")
async def patch_me(
    body: UserProfileUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = UserService(db)
    db_user = await svc.get_by_id(user.id)
    if db_user is None:
        # No local users row (live Supabase): echo the JWT profile unchanged.
        trip_count = await svc.count_trips(user.id)
        return _serialize_from_token(user, trip_count)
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
    if db_user is not None:
        await svc.deactivate(db_user)
        await db.commit()
    return Response(status_code=204)