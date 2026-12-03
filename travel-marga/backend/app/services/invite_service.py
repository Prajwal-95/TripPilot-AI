"""Invite service: creation, revocation, listing."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ForbiddenError, NotFoundError
from app.core.security import hash_token
from app.models.invites import Invite
from app.models.members import MemberRole


class InviteService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create(
        self,
        trip_id: str,
        role: MemberRole,
        expires_in_hours: int,
        created_by: str,
        max_uses: int | None = None,
    ) -> tuple[Invite, str]:
        """Create an invite and return (invite_row, raw_token)."""
        if role == MemberRole.OWNER:
            raise ForbiddenError("Invites cannot grant owner role")
        raw_token = self._generate_token()
        invite = Invite(
            trip_id=trip_id,
            token_hash=hash_token(raw_token),
            role=role,
            expires_at=datetime.now(UTC) + timedelta(hours=expires_in_hours),
            created_by=created_by,
            max_uses=max_uses,
        )
        self.session.add(invite)
        await self.session.flush()
        await self.session.refresh(invite)
        return invite, raw_token

    async def list_active(self, trip_id: str) -> list[Invite]:
        """List all active (non-revoked, non-deactivated) invites for a trip."""
        result = await self.session.execute(
            select(Invite).where(
                Invite.trip_id == trip_id,
                Invite.is_active.is_(True),
                Invite.revoked_at.is_(None),
            )
        )
        return list(result.scalars().all())

    async def list_non_revoked(self, trip_id: str) -> list[Invite]:
        """Backward-compatible alias — lists non-revoked invites."""
        return await self.list_active(trip_id)

    async def revoke(self, trip_id: str, invite_id: str) -> Invite:
        invite = await self.session.get(Invite, invite_id)
        if invite is None or invite.trip_id != trip_id:
            raise NotFoundError("Invite not found")
        if invite.is_revoked:
            raise ConflictError("Invite already revoked")
        invite.revoked_at = datetime.now(UTC)
        invite.is_active = False
        await self.session.flush()
        await self.session.refresh(invite)
        return invite

    @staticmethod
    def _generate_token() -> str:
        return _generate_token()


def _generate_token() -> str:
    import secrets

    return secrets.token_urlsafe(32)
