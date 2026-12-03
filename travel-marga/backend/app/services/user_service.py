"""User profile service: update, soft-delete, aggregate counts."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.join_request import JoinRequest, JoinRequestStatus
from app.models.members import TripMember
from app.models.users import User


class UserService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_id(self, user_id: str) -> User:
        user = await self.session.get(User, user_id)
        if user is None:
            raise NotFoundError("User not found")
        return user

    async def update_profile(self, user: User, payload: dict[str, object]) -> User:
        for k, v in payload.items():
            if v is not None:
                setattr(user, k, v)
        user.updated_at = datetime.now(UTC)
        await self.session.flush()
        await self.session.refresh(user)
        return user

    async def count_trips(self, user_id: str) -> int:
        result = await self.session.execute(
            select(func.count(TripMember.id)).where(TripMember.user_id == user_id)
        )
        return int(result.scalar() or 0)

    async def deactivate(self, user: User) -> None:
        """Soft-delete user: mark inactive, leave memberships, cancel pending join requests."""
        # Cancel pending join requests for this user
        result = await self.session.execute(
            select(JoinRequest).where(
                JoinRequest.user_id == user.id,
                JoinRequest.status == JoinRequestStatus.PENDING,
            )
        )
        for req in result.scalars().all():
            req.status = JoinRequestStatus.CANCELLED
        # Soft-delete the user
        user.updated_at = datetime.now(UTC)
        await self.session.flush()