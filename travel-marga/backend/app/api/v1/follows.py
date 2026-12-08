"""Private follow requests, follower/following counters and strict privacy.

Endpoints (all under ``/api/v1/follows``):

  POST   /request/{target_user_id}   Send a follow request (status = pending)
  POST   /respond/{follow_id}        Accept / decline an incoming request
  DELETE /{target_user_id}           Unfollow or cancel a pending request
  GET    /me                         Strictly owner-only: my followers,
                                     following, pending requests + counts
  GET    /{user_id}                  403 Forbidden for any user_id !=
                                     current_user (lists are strictly private)

All reads/writes are scoped to the authenticated user: a user can only act on
follows they sent (follower_id) or received (following_id). Followers and
following lists are NEVER returned for another user.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import ProgrammingError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from uuid import UUID

from app.api.deps import CurrentUser, get_current_user
from app.core.database import get_db
from app.core.logging import get_logger
from app.models.traveler_profiles import TravelerProfile
from app.models.user_follows import UserFollow
from app.schemas.follows import (
    FollowCard,
    FollowMeResponse,
    FollowRequestResponse,
    FollowRespond,
)

logger = get_logger(__name__)

router = APIRouter(prefix="/follows", tags=["follows"])

PRIVATE_LIST_403 = "Followers and following lists are strictly private"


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
                and_(
                    UserFollow.follower_id == user_id,
                    UserFollow.following_id == other_id,
                ),
                and_(
                    UserFollow.follower_id == other_id,
                    UserFollow.following_id == user_id,
                ),
            )
        )
    )
    return res.scalars().first()


async def _follow_card(
    db: AsyncSession, user_id: str, follow: UserFollow | None = None
) -> FollowCard:
    """Safe card for a user (never email/phone)."""
    profile = await db.get(TravelerProfile, user_id)
    return FollowCard(
        user_id=user_id,
        display_name=profile.display_name if profile else "Traveler",
        avatar_url=profile.avatar_url if profile else None,
        home_city=profile.home_city if profile else None,
        follow_id=str(follow.id) if follow else None,
        status=follow.status if follow else None,
    )


async def _accepted_counts(
    db: AsyncSession, user_id: str
) -> tuple[int, int]:
    """(followers_count, following_count) for accepted follows only.

    Uses ``select(func.count(...))`` so only a single integer is fetched per
    query, and catches ``SQLAlchemyError`` so any database error degrades to
    zero counts instead of a 500.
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
        logger.warning("user_follows read failed (%s); returning zero counts", exc)
        return 0, 0


async def _owner_follow_feed(db: AsyncSession, user_id: str) -> FollowMeResponse:
    """Build the strictly owner-only followers / following / requests feed."""
    try:
        # Accepted followers (they follow me).
        followers_res = await db.execute(
            select(UserFollow.follower_id).where(
                UserFollow.following_id == user_id,
                UserFollow.status == "accepted",
            ).order_by(UserFollow.created_at.desc())
        )
        follower_ids = followers_res.scalars().all()

        # Accepted following (I follow them).
        following_res = await db.execute(
            select(UserFollow).where(
                UserFollow.follower_id == user_id,
                UserFollow.status == "accepted",
            ).order_by(UserFollow.created_at.desc())
        )
        following_rows = following_res.scalars().all()

        # Incoming pending requests (they want to follow me).
        pending_res = await db.execute(
            select(UserFollow).where(
                UserFollow.following_id == user_id,
                UserFollow.status == "pending",
            ).order_by(UserFollow.created_at.desc())
        )
        pending_rows = pending_res.scalars().all()

        followers = [await _follow_card(db, fid) for fid in follower_ids]
        following = [
            await _follow_card(db, f.following_id, f) for f in following_rows
        ]
        pending_requests = [
            await _follow_card(db, f.follower_id, f) for f in pending_rows
        ]
    except ProgrammingError as exc:
        await db.rollback()
        logger.warning("user_follows feed failed (%s); returning empty feed", exc)
        followers = []
        following = []
        pending_requests = []

    followers_count, following_count = await _accepted_counts(db, user_id)
    return FollowMeResponse(
        followers_count=followers_count,
        following_count=following_count,
        followers=followers,
        following=following,
        pending_requests=pending_requests,
    )


# ---------------------------------------------------------------------------
# Follow actions
# ---------------------------------------------------------------------------


@router.post(
    "/request/{target_user_id}",
    response_model=FollowRequestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Send a follow request (follower -> following, status = pending)",
)
async def send_follow_request(
    target_user_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    follower_id = user["id"]
    if not _is_valid_uuid(target_user_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid target user id"
        )
    if target_user_id == follower_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot follow yourself",
        )

    existing = await _get_follow_between(db, follower_id, target_user_id)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Follow request already exists or you are already following this traveler",
        )

    follow = UserFollow(
        follower_id=follower_id,
        following_id=target_user_id,
        status="pending",
    )
    db.add(follow)
    await db.commit()
    await db.refresh(follow)
    return FollowRequestResponse(
        id=str(follow.id),
        follower_id=str(follow.follower_id),
        following_id=str(follow.following_id),
        status=follow.status,
        created_at=str(follow.created_at),
        updated_at=str(follow.updated_at),
    )


@router.post(
    "/respond/{follow_id}",
    response_model=FollowRequestResponse,
    summary="Accept or decline an incoming follow request (followed user only)",
)
async def respond_to_follow_request(
    follow_id: str,
    body: FollowRespond,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    if not _is_valid_uuid(follow_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid follow id"
        )

    follow = await db.get(UserFollow, follow_id)
    if follow is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Follow request not found"
        )
    # Only the followed user (following_id) can accept/decline the request.
    if str(follow.following_id) != user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the followed user can respond to a follow request",
        )
    if follow.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Follow request already responded to",
        )

    follow.status = body.status
    await db.commit()
    await db.refresh(follow)
    return FollowRequestResponse(
        id=str(follow.id),
        follower_id=str(follow.follower_id),
        following_id=str(follow.following_id),
        status=follow.status,
        created_at=str(follow.created_at),
        updated_at=str(follow.updated_at),
    )


@router.delete(
    "/{target_user_id}",
    summary="Unfollow or cancel a pending follow request",
)
async def unfollow_user(
    target_user_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    if not _is_valid_uuid(target_user_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid target user id"
        )
    if target_user_id == user["id"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot unfollow yourself",
        )

    current_user_id = user["id"]
    res = await db.execute(
        select(UserFollow).where(
            or_(
                and_(
                    UserFollow.follower_id == current_user_id,
                    UserFollow.following_id == target_user_id,
                ),
                and_(
                    UserFollow.follower_id == target_user_id,
                    UserFollow.following_id == current_user_id,
                ),
            )
        )
    )
    rows = res.scalars().all()
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No follow relationship found",
        )
    for row in rows:
        await db.delete(row)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Strictly owner-only feed
# ---------------------------------------------------------------------------


@router.get(
    "/me",
    response_model=FollowMeResponse,
    summary="My followers, following and pending requests (owner only)",
)
async def get_my_follows(
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return await _owner_follow_feed(db, user["id"])


@router.get(
    "/{user_id}",
    response_model=FollowMeResponse,
    summary="Followers/following list — strictly private (403 unless self)",
)
async def get_user_follows(
    user_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Followers and following lists are strictly private to the owner.

    Any request for another user's lists is refused with 403 — even if the
    caller is authenticated. This route exists only to enforce that boundary
    explicitly (FastAPI matches /me before this parametric route).
    """
    if not _is_valid_uuid(user_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid user id"
        )
    if user_id != user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=PRIVATE_LIST_403,
        )
    return await _owner_follow_feed(db, user["id"])
