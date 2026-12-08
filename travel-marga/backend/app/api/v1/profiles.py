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

from collections.abc import Mapping
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import ProgrammingError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from uuid import UUID

from app.api.deps import CurrentUser, get_current_user
from app.core.database import get_db
from app.core.logging import get_logger
from app.models.friendship import Friendship
from app.models.trips import Trip
from app.models.traveler_profiles import TravelerProfile
from app.models.members import TripMember
from app.models.user_follows import UserFollow
from app.schemas.profile import ProfileUpdateRequest, TravelerProfileOut

logger = get_logger(__name__)

router = APIRouter()


def _is_valid_uuid(value: str) -> bool:
    try:
        UUID(str(value))
        return True
    except (ValueError, AttributeError, TypeError):
        return False


async def _get_follow_between(
    db: AsyncSession, user_id: str, other_id: str
) -> UserFollow | None:
    """Return the follow row between two users, in either direction."""
    res = await db.execute(
        select(UserFollow).where(
            or_(
                and_(UserFollow.follower_id == user_id, UserFollow.following_id == other_id),
                and_(UserFollow.follower_id == other_id, UserFollow.following_id == user_id),
            )
        )
    )
    return res.scalars().first()


def _serialize_public(
    profile: TravelerProfile | None,
    completed: int,
    hosted: int,
    *,
    is_friend: bool,
    friendship_status: Literal["pending", "accepted", "declined"] | None,
    friendship_id: str | None,
    follow_status: Literal["pending", "accepted", "declined"] | None,
    follow_id: str | None,
) -> dict[str, Any]:
    """Public profile card — NEVER email/phone/emergency_contact_phone.

    When locked (not friends, not an accepted follow, not self) only
    identity fields are returned; bio/home_city/travel_styles/languages stay
    hidden. ``follow_status``/``follow_id`` are always safe to return.
    """
    locked = not (is_friend or follow_status == "accepted")
    data: dict[str, Any] = {
        "user_id": profile.user_id if profile else "",
        "display_name": profile.display_name if profile else "Traveler",
        "avatar_url": profile.avatar_url if profile else None,
        "is_friend": is_friend,
        "friendship_status": friendship_status,
        "friendship_id": friendship_id,
        "follow_status": follow_status,
        "follow_id": follow_id,
        "profile_locked": locked,
    }
    if not locked and profile is not None:
        data.update(
            {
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
        )
    return data


async def _get_friendship_between(db: AsyncSession, user_id: str, other_id: str):
    """Return the friendship row between two users, in either direction."""
    res = await db.execute(
        select(Friendship).where(
            or_(
                and_(Friendship.requester_id == user_id, Friendship.addressee_id == other_id),
                and_(Friendship.requester_id == other_id, Friendship.addressee_id == user_id),
            )
        )
    )
    return res.scalars().first()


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


def _profile_field(profile: Any, name: str) -> Any:
    """Read a profile field from either a ``TravelerProfile`` ORM instance or a
    plain mapping of field values. Used so callers can snapshot field values
    before ``commit()`` (avoiding post-commit lazy-loads that raise
    ``MissingGreenlet`` inside the request greenlet) and still reuse this
    serializer.
    """
    if isinstance(profile, Mapping):
        return profile[name]
    return getattr(profile, name)


def _serialize(
    profile: Any, completed: int, hosted: int, followers_count: int = 0, following_count: int = 0
) -> dict[str, Any]:
    return {
        "user_id": _profile_field(profile, "user_id"),
        "display_name": _profile_field(profile, "display_name"),
        "avatar_url": _profile_field(profile, "avatar_url"),
        "bio": _profile_field(profile, "bio"),
        "home_city": _profile_field(profile, "home_city"),
        "gender": _profile_field(profile, "gender"),
        "travel_styles": list(_profile_field(profile, "travel_styles") or []),
        "languages": list(_profile_field(profile, "languages") or []),
        "emergency_contact_name": _profile_field(profile, "emergency_contact_name"),
        "emergency_contact_phone": _profile_field(profile, "emergency_contact_phone"),
        "trust_badges": {
            "email_verified": bool(_profile_field(profile, "is_email_verified")),
            "phone_verified": bool(_profile_field(profile, "is_phone_verified")),
            "id_verified": bool(_profile_field(profile, "is_id_verified")),
        },
        "completed_trips_count": completed,
        "hosted_trips_count": hosted,
        "followers_count": followers_count,
        "following_count": following_count,
    }


async def _follow_counts_for_profile(
    db: AsyncSession, user_id: str
) -> tuple[int, int]:
    """(followers_count, following_count) for a profile subject, safe fallback.

    Uses ``select(func.count(...))`` so only a single integer is fetched per
    query (no row materialization), and catches ``SQLAlchemyError`` so *any*
    database error — not just a missing table — degrades to zero counts
    instead of a 500.
    """
    try:
        followers = (
            await db.execute(
                select(func.count(UserFollow.id)).where(
                    UserFollow.following_id == user_id,
                    UserFollow.status == "accepted",
                )
            )
        ).scalar() or 0
        following = (
            await db.execute(
                select(func.count(UserFollow.id)).where(
                    UserFollow.follower_id == user_id,
                    UserFollow.status == "accepted",
                )
            )
        ).scalar() or 0
        return int(followers), int(following)
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.warning("user_follows counts failed (%s); returning zeros", exc)
        return 0, 0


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
        "followers_count": 0,
        "following_count": 0,
    }


async def _respond(db: AsyncSession, user: CurrentUser) -> dict[str, Any]:
    """Load + serialize the caller's profile, degrading gracefully on errors."""
    try:
        profile = await _ensure_profile(db, user)
        # Snapshot the profile's scalar field values while the ORM attributes
        # are guaranteed loaded, i.e. BEFORE ``commit()``. Accessing them after
        # ``commit()`` inside the request greenlet can trigger a lazy-load via
        # ``await_()`` that SQLAlchemy cannot serve outside a
        # ``greenlet_spawn`` context (``MissingGreenlet``), because
        # ``db.execute()`` is wrapped in ``greenlet_spawn`` but plain attribute
        # access is not.
        snapshot = {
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
            "is_email_verified": profile.is_email_verified,
            "is_phone_verified": profile.is_phone_verified,
            "is_id_verified": profile.is_id_verified,
        }
        await db.commit()
    except ProgrammingError as exc:
        # ``traveler_profiles`` missing OR schema drift (e.g. a column type
        # mismatch) — log the real cause and degrade gracefully, never 500.
        await db.rollback()
        logger.warning("traveler_profiles read failed (%s); returning default profile", exc)
        completed, hosted = await _safe_counts(db, user["id"])
        return _default_profile(user, completed, hosted)
    completed, hosted = await _safe_counts(db, snapshot["user_id"])
    followers_count, following_count = await _follow_counts_for_profile(
        db, snapshot["user_id"]
    )
    return _serialize(
        snapshot, completed, hosted, followers_count, following_count
    )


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
    # Snapshot the updated field values while the ORM attributes are guaranteed
    # loaded, i.e. BEFORE ``commit()`` (see _respond for the MissingGreenlet
    # rationale).
    snapshot = {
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
        "is_email_verified": profile.is_email_verified,
        "is_phone_verified": profile.is_phone_verified,
        "is_id_verified": profile.is_id_verified,
    }
    try:
        await db.commit()
    except ProgrammingError as exc:
        await db.rollback()
        logger.warning("traveler_profiles update not persisted (%s)", exc)
        completed, hosted = await _safe_counts(db, user["id"])
        return _default_profile(user, completed, hosted)
    completed, hosted = await _safe_counts(db, snapshot["user_id"])
    followers_count, following_count = await _follow_counts_for_profile(
        db, snapshot["user_id"]
    )
    return _serialize(
        snapshot, completed, hosted, followers_count, following_count
    )


@router.post("/me/verify-phone", response_model=TravelerProfileOut, summary="Earn the Phone Verified / Safety Ready badge")
async def verify_phone(
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Lightweight self-attestation endpoint (OTP-ready). Records phone readiness."""
    try:
        profile = await _ensure_profile(db, user)
        profile.is_phone_verified = True
        # Snapshot before ``commit()`` to avoid post-commit lazy-load
        # MissingGreenlet in the request greenlet (see _respond).
        snapshot = {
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
            "is_email_verified": profile.is_email_verified,
            "is_phone_verified": profile.is_phone_verified,
            "is_id_verified": profile.is_id_verified,
        }
        await db.commit()
    except ProgrammingError:
        await db.rollback()
        logger.warning("traveler_profiles table unavailable; phone badge not persisted")
        completed, hosted = await _safe_counts(db, user["id"])
        return _default_profile(user, completed, hosted)
    completed, hosted = await _safe_counts(db, snapshot["user_id"])
    followers_count, following_count = await _follow_counts_for_profile(
        db, snapshot["user_id"]
    )
    return _serialize(
        snapshot, completed, hosted, followers_count, following_count
    )


@router.get("/{user_id}", summary="Public traveler profile card (privacy-gated)")
async def get_public(
    user_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Return a public profile card.

    * Self (``current_user.id == user_id``) or ACCEPTED friends → full safe
      card (bio, home city, styles, languages, badges, counts).
    * Everyone else → identity only (name, avatar, friendship state) with
      ``profile_locked: true``; sensitive fields stay hidden.

    ``email``, ``phone`` and ``emergency_contact_phone`` are NEVER returned.
    """
    if not _is_valid_uuid(user_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid user id"
        )

    viewer_id = user["id"]
    is_self = viewer_id == user_id

    # Resolve friendship state between viewer and target (either direction).
    friendship: Friendship | None = None
    if not is_self:
        try:
            friendship = await _get_friendship_between(db, viewer_id, user_id)
        except ProgrammingError:
            await db.rollback()
            friendship = None

    is_friend = is_self or (
        friendship is not None and friendship.status == "accepted"
    )
    friendship_status: Literal["pending", "accepted", "declined"] | None = None
    if is_self:
        friendship_status = "accepted"
    elif friendship is not None:
        friendship_status = friendship.status

    # Resolve follow state between viewer and target (either direction).
    follow: UserFollow | None = None
    if not is_self:
        try:
            follow = await _get_follow_between(db, viewer_id, user_id)
        except ProgrammingError:
            await db.rollback()
            follow = None
    follow_status: Literal["pending", "accepted", "declined"] | None = None
    follow_id: str | None = None
    if follow is not None:
        follow_status = follow.status
        follow_id = str(follow.id)

    # Load the target's traveler profile.
    profile: TravelerProfile | None = None
    try:
        profile = await db.get(TravelerProfile, user_id)
    except ProgrammingError:
        await db.rollback()
        logger.warning("traveler_profiles table unavailable; public profile empty")
        profile = None

    if profile is None:
        return _serialize_public(
            None,
            0,
            0,
            is_friend=is_friend,
            friendship_status=friendship_status,
            friendship_id=friendship.id if friendship else None,
            follow_status=follow_status,
            follow_id=follow_id,
        )

    completed, hosted = await _safe_counts(db, profile.user_id)
    return _serialize_public(
        profile,
        completed,
        hosted,
        is_friend=is_friend,
        friendship_status=friendship_status,
        friendship_id=friendship.id if friendship else None,
        follow_status=follow_status,
        follow_id=follow_id,
    )