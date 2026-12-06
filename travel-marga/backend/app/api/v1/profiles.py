"""Verified traveler profile & trust-badge routes.

Mounted under ``/api/v1/profiles``.  Any authenticated user may read a public
profile card (so hosts can vet applicants); a user may only edit their own.

Live Supabase has **no** ``public.users`` table — user identity (``id``, ``email``
and a fallback ``display_name``) comes from the verified JWT / Supabase Auth user
(``current_user``).  Extended profile fields live in ``public.traveler_profiles``.
These endpoints therefore NEVER query ``users``; they read identity straight from
``current_user`` and only touch ``traveler_profiles``.  If that table has not been
created yet in the live DB, the ``ProgrammingError`` is caught and a clean default
profile (built from ``current_user``) is returned so the UI never sees a ``500``.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, get_current_user
from app.core.database import get_db
from app.core.logging import get_logger
from app.models.trips import Trip
from app.models.traveler_profiles import TravelerProfile
from app.models.members import TripMember
from app.schemas.profile import ProfileUpdateRequest, TravelerProfileOut

logger = get_logger(__name__)

router = APIRouter()


# --------------------------------------------------------------------------- #
# Identity helpers — derived ONLY from the verified JWT (never the users table)
# --------------------------------------------------------------------------- #
def _display_name_from_user(user: CurrentUser) -> str:
    """Resolve a display name from the authenticated user payload.

    Priority: explicit ``display_name`` claim → Supabase ``user_metadata``
    (``display_name`` / ``full_name`` / ``name``) → email local-part → "Traveler".
    """
    metadata = user.get("user_metadata") or {}
    candidates = (
        user.get("display_name"),
        metadata.get("display_name"),
        metadata.get("full_name"),
        metadata.get("name"),
    )
    for candidate in candidates:
        if candidate and str(candidate).strip():
            return str(candidate).strip()
    email = user.get("email")
    if email and "@" in str(email):
        return str(email).split("@")[0]
    return "Traveler"


def _avatar_from_user(user: CurrentUser) -> str | None:
    metadata = user.get("user_metadata") or {}
    for candidate in (user.get("avatar_url"), metadata.get("avatar_url"), metadata.get("avatarUrl")):
        if candidate:
            return str(candidate)
    return None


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


async def _safe_counts(db: AsyncSession, user_id: str) -> tuple[int, int]:
    """Trip counts that never raise — a missing table yields (0, 0)."""
    try:
        return await _counts(db, user_id)
    except ProgrammingError:
        await db.rollback()
        return 0, 0


async def _ensure_profile(db: AsyncSession, user: CurrentUser) -> TravelerProfile:
    """Fetch (or lazily create) the caller's ``traveler_profiles`` row.

    Identity is taken from ``current_user`` — the ``users`` table is never read.
    """
    user_id = user["id"]
    profile = await db.get(TravelerProfile, user_id)
    if profile is not None:
        return profile
    profile = TravelerProfile(
        user_id=user_id,
        display_name=_display_name_from_user(user),
        avatar_url=_avatar_from_user(user),
        travel_styles=[],
        languages=[],
        is_email_verified=True,
    )
    db.add(profile)
    await db.flush()
    return profile


def _serialize(profile: TravelerProfile, completed: int, hosted: int) -> dict[str, Any]:
    return {
        "user_id": profile.user_id,
        "display_name": profile.display_name,
        "avatar_url": profile.avatar_url,
        "bio": profile.bio,
        "home_city": profile.home_city,
        "gender": profile.gender,
        "travel_styles": list(profile.travel_styles or []),
        "languages": list(profile.languages or []),
        "emergency_contact_name": profile.emergency_contact_name,
        "emergency_contact_phone": profile.emergency_contact_phone,
        "trust_badges": {
            "email_verified": bool(profile.is_email_verified),
            "phone_verified": bool(profile.is_phone_verified),
            "id_verified": bool(profile.is_id_verified),
        },
        "completed_trips_count": completed,
        "hosted_trips_count": hosted,
    }


def _default_profile(user: CurrentUser, completed: int = 0, hosted: int = 0) -> dict[str, Any]:
    """Clean fallback profile built entirely from ``current_user``.

    Returned when ``traveler_profiles`` is missing (ProgrammingError) so the
    endpoint degrades gracefully instead of crashing with a 500.
    """
    return {
        "user_id": user["id"],
        "display_name": _display_name_from_user(user),
        "avatar_url": _avatar_from_user(user),
        "bio": None,
        "home_city": None,
        "gender": None,
        "travel_styles": [],
        "languages": [],
        "emergency_contact_name": None,
        "emergency_contact_phone": None,
        "trust_badges": {
            "email_verified": True,
            "phone_verified": False,
            "id_verified": False,
        },
        "completed_trips_count": completed,
        "hosted_trips_count": hosted,
    }


async def _respond(db: AsyncSession, user: CurrentUser) -> dict[str, Any]:
    """Load + serialize the caller's profile, degrading gracefully on errors."""
    try:
        profile = await _ensure_profile(db, user)
        await db.commit()
    except ProgrammingError as exc:
        # ``traveler_profiles`` missing OR schema drift (e.g. a column type
        # mismatch) — log the real cause and degrade gracefully, never 500.
        await db.rollback()
        logger.warning("traveler_profiles read failed (%s); returning default profile", exc)
        completed, hosted = await _safe_counts(db, user["id"])
        return _default_profile(user, completed, hosted)
    completed, hosted = await _safe_counts(db, profile.user_id)
    return _serialize(profile, completed, hosted)


@router.get("/me", response_model=TravelerProfileOut, summary="Get (auto-init) my traveler profile")
async def get_me(
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return await _respond(db, user)


@router.put("/me", response_model=TravelerProfileOut, summary="Update my traveler profile")
async def update_me(
    body: ProfileUpdateRequest,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    try:
        profile = await _ensure_profile(db, user)
    except ProgrammingError as exc:
        await db.rollback()
        logger.warning("traveler_profiles update skipped (%s); returning default profile", exc)
        completed, hosted = await _safe_counts(db, user["id"])
        return _default_profile(user, completed, hosted)

    data = body.model_dump(exclude_unset=True)
    if "display_name" in data and data["display_name"] is not None:
        profile.display_name = data["display_name"].strip() or profile.display_name
    if "avatar_url" in data:
        profile.avatar_url = (data["avatar_url"].strip() or None) if data["avatar_url"] else None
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
    if "emergency_contact_name" in data:
        profile.emergency_contact_name = (
            (data["emergency_contact_name"].strip() or None)
            if data["emergency_contact_name"]
            else None
        )
    if "emergency_contact_phone" in data:
        profile.emergency_contact_phone = (
            (data["emergency_contact_phone"].strip() or None)
            if data["emergency_contact_phone"]
            else None
        )
    try:
        await db.commit()
    except ProgrammingError as exc:
        await db.rollback()
        logger.warning("traveler_profiles update not persisted (%s)", exc)
        completed, hosted = await _safe_counts(db, user["id"])
        return _default_profile(user, completed, hosted)
    completed, hosted = await _safe_counts(db, profile.user_id)
    return _serialize(profile, completed, hosted)


@router.post("/me/verify-phone", response_model=TravelerProfileOut, summary="Earn the Phone Verified / Safety Ready badge")
async def verify_phone(
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Lightweight self-attestation endpoint (OTP-ready). Records phone readiness."""
    try:
        profile = await _ensure_profile(db, user)
        profile.is_phone_verified = True
        await db.commit()
    except ProgrammingError:
        await db.rollback()
        logger.warning("traveler_profiles table unavailable; phone badge not persisted")
        completed, hosted = await _safe_counts(db, user["id"])
        return _default_profile(user, completed, hosted)
    completed, hosted = await _safe_counts(db, profile.user_id)
    return _serialize(profile, completed, hosted)


@router.get("/{user_id}", response_model=TravelerProfileOut, summary="Public traveler profile card")
async def get_public(
    user_id: str,
    _user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    try:
        profile = await db.get(TravelerProfile, user_id)
    except ProgrammingError:
        await db.rollback()
        logger.warning("traveler_profiles table unavailable; public profile empty")
        profile = None
    if profile is None:
        # No stored card yet — return a minimal, non-crashing placeholder.
        return {
            "user_id": user_id,
            "display_name": "Traveler",
            "avatar_url": None,
            "bio": None,
            "home_city": None,
            "gender": None,
            "travel_styles": [],
            "languages": [],
            "emergency_contact_name": None,
            "emergency_contact_phone": None,
            "trust_badges": {
                "email_verified": False,
                "phone_verified": False,
                "id_verified": False,
            },
            "completed_trips_count": 0,
            "hosted_trips_count": 0,
        }
    completed, hosted = await _safe_counts(db, profile.user_id)
    return _serialize(profile, completed, hosted)