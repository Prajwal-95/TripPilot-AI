"""Refresh token repository."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.refresh_tokens import RefreshToken


class RefreshTokenRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_hash(self, token_hash: str) -> RefreshToken | None:
        result = await self.session.execute(
            select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        )
        return result.scalar_one_or_none()

    async def create(self, rt: RefreshToken) -> RefreshToken:
        self.session.add(rt)
        await self.session.flush()
        await self.session.refresh(rt)
        return rt

    async def revoke(self, rt: RefreshToken) -> None:
        rt.revoked_at = datetime.now(UTC)
        await self.session.flush()

    def build(
        self,
        user_id: str,
        family_id: str,
        token_hash: str,
        expires_at: datetime,
    ) -> RefreshToken:
        """Create an *attached* RefreshToken row (not yet flushed)."""
        return RefreshToken(
            user_id=user_id,
            family_id=family_id,
            token_hash=token_hash,
            expires_at=expires_at,
        )

    async def finalize_families(self) -> None:
        """Set family_id = row.id for newly-created root tokens (family_id=='')."""
        result = await self.session.execute(
            select(RefreshToken).where(RefreshToken.family_id == "")
        )
        for r in result.scalars().all():
            r.family_id = r.id

    async def revoke_family(self, family_id: str) -> None:
        """Revoke every non-revoked token in a family (defence against replay)."""
        now = datetime.now(UTC)
        stmt = (
            update(RefreshToken)
            .where(
                RefreshToken.family_id == family_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        await self.session.execute(stmt)
