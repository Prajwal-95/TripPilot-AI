"""Privacy-first friend requests and mutual-accept direct messaging.

Endpoints:
  POST   /api/v1/friends/request/{target_user_id}
  POST   /api/v1/friends/respond/{friendship_id}
  GET    /api/v1/friends
  GET    /api/v1/friends/{friend_id}/messages
  POST   /api/v1/friends/{friend_id}/messages

All reads/writes are gated so a user can only act on friendships and messages
involving themselves, and 1-on-1 messaging requires an ACCEPTED friendship.
"""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, get_current_user
from app.core.database import get_db
from app.core.logging import get_logger
from app.models.friendship import DirectMessage, Friendship
from app.models.traveler_profiles import TravelerProfile
from app.schemas.friends import (
    DirectMessageCreateRequest,
    DirectMessageListResponse,
    DirectMessageResponse,
    FriendCard,
    FriendListResponse,
    FriendRequestRespond,
    FriendRequestResponse,
)

logger = get_logger(__name__)

router = APIRouter(prefix="/friends", tags=["friends"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _is_valid_uuid(value: str) -> bool:
    try:
        UUID(str(value))
        return True
    except (ValueError, AttributeError, TypeError):
        return False


async def _get_friendship(db: AsyncSession, user_id: str, other_id: str) -> Friendship | None:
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


async def _friend_card(db: AsyncSession, user_id: str, friendship: Friendship | None = None) -> FriendCard:
    """Build a safe friend card (never email/phone) for a user."""
    profile = await db.get(TravelerProfile, user_id)
    status = friendship.status if friendship is not None else None
    friendship_id = friendship.id if friendship is not None else None
    return FriendCard(
        user_id=user_id,
        display_name=profile.display_name if profile else "Traveler",
        avatar_url=profile.avatar_url if profile else None,
        home_city=profile.home_city if profile else None,
        travel_styles=list(profile.travel_styles or []) if profile else [],
        languages=list(profile.languages or []) if profile else [],
        friendship_id=friendship_id,
        status=status,
    )


def _profile_complete(profile: TravelerProfile | None) -> bool:
    """Mandatory completion gate: photo + display name + home city + >=1 style + >=1 language."""
    if profile is None:
        return False
    return bool(
        profile.avatar_url
        and profile.display_name and profile.display_name.strip()
        and profile.home_city and profile.home_city.strip()
        and len(list(profile.travel_styles or [])) >= 1
        and len(list(profile.languages or [])) >= 1
    )


def _friendship_response(friendship: Friendship) -> FriendRequestResponse:
    return FriendRequestResponse(
        id=str(friendship.id),
        requester_id=str(friendship.requester_id),
        addressee_id=str(friendship.addressee_id),
        status=friendship.status,
        created_at=str(friendship.created_at),
        updated_at=str(friendship.updated_at),
    )


# ---------------------------------------------------------------------------
# Friend requests
# ---------------------------------------------------------------------------


@router.post(
    "/request/{target_user_id}",
    response_model=FriendRequestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Send a friend request (auto-accepts an incoming pending one)",
)
async def send_friend_request(
    target_user_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    requester_id = user["id"]
    if not _is_valid_uuid(target_user_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid target user id")
    if target_user_id == requester_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot send a friend request to yourself",
        )

    existing = await _get_friendship(db, requester_id, target_user_id)
    if existing is not None:
        # An incoming pending request from the target → auto-accept (mutual).
        if (
            existing.status == "pending"
            and existing.requester_id == target_user_id
            and existing.addressee_id == requester_id
        ):
            existing.status = "accepted"
            await db.commit()
            await db.refresh(existing)
            return _friendship_response(existing)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Friend request already exists or you are already friends",
        )

    friendship = Friendship(requester_id=requester_id, addressee_id=target_user_id, status="pending")
    db.add(friendship)
    await db.commit()
    await db.refresh(friendship)
    return _friendship_response(friendship)


@router.post(
    "/respond/{friendship_id}",
    response_model=FriendRequestResponse,
    summary="Accept or decline an incoming friend request (addressee only)",
)
async def respond_to_friend_request(
    friendship_id: str,
    body: FriendRequestRespond,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    if not _is_valid_uuid(friendship_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid friendship id")

    friendship = await db.get(Friendship, friendship_id)
    if friendship is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Friend request not found")
    if friendship.addressee_id != user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the addressee can respond to a friend request",
        )
    if friendship.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Friend request already responded to",
        )

    friendship.status = body.status
    await db.commit()
    await db.refresh(friendship)
    return _friendship_response(friendship)


@router.get(
    "",
    response_model=FriendListResponse,
    summary="List friends, incoming requests, and outgoing requests",
)
async def list_friends(
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    user_id = user["id"]
    res = await db.execute(
        select(Friendship).where(
            or_(Friendship.requester_id == user_id, Friendship.addressee_id == user_id)
        )
    )
    friendships = res.scalars().all()

    friends: list[FriendCard] = []
    incoming: list[FriendCard] = []
    outgoing: list[FriendCard] = []

    for f in friendships:
        other_id = f.addressee_id if f.requester_id == user_id else f.requester_id
        card = await _friend_card(db, other_id, f)
        if f.status == "accepted":
            friends.append(card)
        elif f.status == "pending":
            if f.requester_id == user_id:
                outgoing.append(card)
            else:
                incoming.append(card)
        # declined requests are not surfaced

    return FriendListResponse(friends=friends, incoming_requests=incoming, outgoing_requests=outgoing)


# ---------------------------------------------------------------------------
# Friend-only direct messages
# ---------------------------------------------------------------------------


async def _require_friendship(db: AsyncSession, user_id: str, friend_id: str) -> Friendship:
    friendship = await _get_friendship(db, user_id, friend_id)
    if friendship is None or friendship.status != "accepted":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only message accepted friends",
        )
    return friendship


async def _serialize_direct_message(
    db: AsyncSession, msg: DirectMessage
) -> DirectMessageResponse:
    profile = await db.get(TravelerProfile, msg.sender_id)
    return DirectMessageResponse(
        id=msg.id,
        sender_id=msg.sender_id,
        recipient_id=msg.recipient_id,
        sender_name=profile.display_name if profile else "Traveler",
        sender_avatar_url=profile.avatar_url if profile else None,
        body=msg.body,
        created_at=str(msg.created_at),
    )


@router.get(
    "/{friend_id}/messages",
    response_model=DirectMessageListResponse,
    summary="List direct messages with an accepted friend",
)
async def get_direct_messages(
    friend_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    limit: int = Query(default=100, ge=1, le=500),
) -> Any:
    user_id = user["id"]
    if not _is_valid_uuid(friend_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid friend id")
    await _require_friendship(db, user_id, friend_id)

    res = await db.execute(
        select(DirectMessage).where(
            or_(
                and_(DirectMessage.sender_id == user_id, DirectMessage.recipient_id == friend_id),
                and_(DirectMessage.sender_id == friend_id, DirectMessage.recipient_id == user_id),
            )
        ).order_by(DirectMessage.created_at.asc()).limit(limit)
    )
    messages = [await _serialize_direct_message(db, m) for m in res.scalars().all()]
    return DirectMessageListResponse(messages=messages)


@router.post(
    "/{friend_id}/messages",
    response_model=DirectMessageResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Send a direct message to an accepted friend",
)
async def post_direct_message(
    friend_id: str,
    body: DirectMessageCreateRequest,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    user_id = user["id"]
    if not _is_valid_uuid(friend_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid friend id")
    await _require_friendship(db, user_id, friend_id)

    msg = DirectMessage(sender_id=user_id, recipient_id=friend_id, body=body.body)
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    return await _serialize_direct_message(db, msg)
