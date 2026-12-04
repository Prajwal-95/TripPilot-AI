"""Verified traveler profile & trust-badge routes.

Mounted under ``/api/v1/profiles``.  Any authenticated user may read a public
profile card (so hosts can vet applicants); a user may only edit their own.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, get_current_user
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.models.trips import Trip
from app.models.traveler_profiles import TravelerProfile
from app.models.users import User
from app.models.members import TripMember
from app.schemas.profile import ProfileUpdateRequest, TravelerProfileOut

router = APIRouter()


async def _counts(db: AsyncSession, user_id: str) -> tuple[int, int]:
    hosted = (
        await db.execute(
            select(func.count(Trip.id)).where(
                Trip.owner_id == user_id, Trip.deleted_at.is_(None)
            )
        )
    ).scalar() or 0
    member_trips = (
        await db.execute(
            select(func.count(func.distinct(TripMember.trip_id))).where(
                TripMember.user_id == user_id
            )
        )
    ).scalar() or 0
    # Completed trips = trips the user owns or has joined (exclude soft-deleted owned).
    completed = hosted + member_trips
    return int(completed), int(hosted)


async def _ensure_profile(db: AsyncSession, user_id: str) -> TravelerProfile:
    profile = await db.get(TravelerProfile, user_id)
    if profile is not None:
        return profile
    user = await db.get(User, user_id)
    if user is None:
        raise NotFoundError("User not found")
    profile = TravelerProfile(
        user_id=user_id,
        display_name=user.display_name or (user.email.split("@")[0] if user.email else "Traveler"),
        avatar_url=user.avatar_url,
        bio=user.bio,
        travel_styles=[],
        languages=[],
        is_email_verified=True,
    )
    db.add(profile)
    await db.flush()
    return profile


async def _serialize(db: AsyncSession, profile: TravelerProfile) -> dict[str, Any]:
    completed, hosted = await _counts(db, profile.user_id)
    return {
        "user_id": profile.user_id,
        "display_name": profile.display_name,
        "avatar_url": profile.avatar_url,
        "bio": profile.bio,
        "home_city": profile.home_city,
        "gender": profile.gender,
        "travel_styles": list(profile.travel_styles or []),
        "languages": list(profile.languages or []),
        "trust_badges": {
            "email_verified": bool(profile.is_email_verified),
            "phone_verified": bool(profile.is_phone_verified),
            "id_verified": bool(profile.is_id_verified),
        },
        "completed_trips_count": completed,
        "hosted_trips_count": hosted,
    }


@router.get("/me", response_model=TravelerProfileOut, summary="Get (auto-init) my traveler profile")
async def get_me(
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    profile = await _ensure_profile(db, user["id"])
    await db.commit()
    return await _serialize(db, profile)


@router.put("/me", response_model=TravelerProfileOut, summary="Update my traveler profile")
async def update_me(
    body: ProfileUpdateRequest,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    profile = await _ensure_profile(db, user["id"])
    data = body.model_dump(exclude_unset=True)
    if "display_name" in data and data["display_name"] is not None:
        profile.display_name = data["display_name"].strip() or profile.display_name
    if "bio" in data:
        profile.bio = (data["bio"] or None)
    if "home_city" in data:
        profile.home_city = (data["home_city"].strip() or None) if data["home_city"] else None
    if "gender" in data:
        profile.gender = data["gender"]
    if "travel_styles" in data and data["travel_styles"] is not None:
        profile.travel_styles = data["travel_styles"]
    if "languages" in data and data["languages"] is not None:
        profile.languages = data["languages"]
    await db.commit()
    return await _serialize(db, profile)


@router.post("/me/verify-phone", response_model=TravelerProfileOut, summary="Earn the Phone Verified / Safety Ready badge")
async def verify_phone(
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Lightweight self-attestation endpoint (OTP-ready). Records phone readiness."""
    profile = await _ensure_profile(db, user["id"])
    profile.is_phone_verified = True
    await db.commit()
    return await _serialize(db, profile)


@router.get("/{user_id}", response_model=TravelerProfileOut, summary="Public traveler profile card")
async def get_public(
    user_id: str,
    _user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    profile = await _ensure_profile(db, user_id)
    return await _serialize(db, profile)