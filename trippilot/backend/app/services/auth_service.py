"""Authentication service: register, login, refresh (with token families).

All data access goes through ``UserRepository`` and ``RefreshTokenRepository``;
no raw ``session.execute(select(...))`` queries live in this service.
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import ConflictError, UnauthorizedError
from app.core.security import (
    create_access_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.users import User
from app.repositories.refresh_token_repository import RefreshTokenRepository
from app.repositories.user_repository import UserRepository


def _normalise_email(email: str) -> str:
    return email.strip().lower()


class AuthService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self._users = UserRepository(session)
        self._tokens = RefreshTokenRepository(session)

    async def register(self, email: str, display_name: str, password: str) -> User:
        norm = _normalise_email(email)
        if await self._users.get_by_email(norm):
            raise ConflictError("Email already registered")
        user = User(
            email=norm,
            display_name=display_name.strip(),
            password_hash=hash_password(password),
        )
        return await self._users.create(user)

    async def login(self, email: str, password: str) -> tuple[User, str]:
        norm = _normalise_email(email)
        user = await self._users.get_by_email(norm)
        if not user or not verify_password(password, user.password_hash):
            raise UnauthorizedError("Invalid credentials")
        token = self._issue_refresh(user.id, family_id=None)
        return user, token

    async def refresh(self, token: str) -> tuple[User, str]:
        """Validate, rotate, and return (user, new_token). Reuse revokes family."""
        token_hash = hash_token(token)
        rt = await self._tokens.get_by_hash(token_hash)
        if rt is None:
            raise UnauthorizedError("Invalid or expired refresh token")
        if rt.is_revoked:
            await self._revoke_family(rt.family_id)
            await self.session.commit()
            raise UnauthorizedError("Refresh token reuse detected; family revoked")
        if rt.is_expired:
            raise UnauthorizedError("Refresh token expired")
        user = await self._users.get_by_id(rt.user_id)
        if user is None:
            raise UnauthorizedError("User no longer exists")
        rt.revoked_at = datetime.now(UTC)
        new_token = self._issue_refresh(user.id, family_id=rt.family_id)
        await self.session.flush()
        return user, new_token

    async def logout(self, token: str) -> None:
        token_hash = hash_token(token)
        rt = await self._tokens.get_by_hash(token_hash)
        if rt:
            await self._revoke_family(rt.family_id)

    def _issue_refresh(self, user_id: str, family_id: str | None) -> str:
        token = secrets.token_urlsafe(48)
        row = self._tokens.build(
            user_id=user_id,
            family_id=family_id or "",
            token_hash=hash_token(token),
            expires_at=datetime.now(UTC) + timedelta(seconds=settings.refresh_token_ttl_seconds),
        )
        self.session.add(row)
        return token

    async def finalize_families(self) -> None:
        """Set family_id = row.id for newly-created root tokens (family_id=='')."""
        await self._tokens.finalize_families()

    async def _revoke_family(self, family_id: str) -> None:
        await self._tokens.revoke_family(family_id)

    def make_access_token(self, user: User) -> str:
        return create_access_token(user.id, user.email)
