"""Authentication service: register, login, refresh (with token families),
failed-login lockout, and password reset.

All data access goes through repositories; no raw ``session.execute`` queries
live in this service.
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import ConflictError, GoneError, UnauthorizedError
from app.core.logging import get_logger
from app.core.security import (
    create_access_token,
    generate_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.password_reset_token import PasswordResetToken
from app.models.users import User
from app.repositories.password_reset_token_repository import PasswordResetTokenRepository
from app.repositories.refresh_token_repository import RefreshTokenRepository
from app.repositories.user_repository import UserRepository

# Lockout thresholds (server-side, never trusted from the client).
FAILED_LOGIN_LIMIT = settings.login_rate_limit  # 5 attempts
LOCKOUT_WINDOW_SECONDS = settings.login_rate_window_seconds  # 15 minutes
RESET_TTL_SECONDS = 15 * 60  # 15 minutes

logger = get_logger(__name__)


def _normalise_email(email: str) -> str:
    return email.strip().lower()


class AuthService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self._users = UserRepository(session)
        self._tokens = RefreshTokenRepository(session)
        self._resets = PasswordResetTokenRepository(session)

    # ------------------------------------------------------------------ #
    # Registration
    # ------------------------------------------------------------------ #
    async def register(self, email: str, display_name: str, password: str) -> User:
        norm = _normalise_email(email)
        if await self._users.get_by_email(norm):
            raise ConflictError("Email already registered")
        self._require_strong_password(password)
        user = User(
            email=norm,
            display_name=display_name.strip(),
            password_hash=hash_password(password),
            password_changed_at=datetime.now(UTC),
        )
        return await self._users.create(user)

    # ------------------------------------------------------------------ #
    # Login with failed-attempt tracking & lockout
    # ------------------------------------------------------------------ #
    async def login(self, email: str, password: str) -> tuple[User, str]:
        norm = _normalise_email(email)
        user = await self._users.get_by_email(norm)
        if user is None:
            # Constant-ish work even when the user does not exist (mitigates
            # user enumeration via timing) — still raises Unauthorized.
            _ = verify_password(password, "x")
            logger.warning("login_failed email=%s reason=user_not_found", norm)
            raise UnauthorizedError("Invalid credentials")

        if user.locked_until and user.locked_until > datetime.now(UTC):
            logger.warning(
                "login_blocked email=%s reason=account_locked locked_until=%s",
                norm,
                user.locked_until.isoformat(),
            )
            raise UnauthorizedError(
                "Account temporarily locked due to repeated failed login attempts. Try again later."
            )

        if not verify_password(password, user.password_hash):
            await self._record_failed_login(user)
            logger.warning(
                "login_failed email=%s reason=invalid_password failed_count=%s",
                norm,
                user.failed_login_count,
            )
            raise UnauthorizedError("Invalid credentials")

        # Successful login — clear any prior failure state.
        user.failed_login_count = 0
        user.locked_until = None
        await self.session.flush()
        logger.info("login_success email=%s user_id=%s", norm, user.id)

        token = self._issue_refresh(user.id, family_id=None)
        return user, token

    async def _record_failed_login(self, user: User) -> None:
        user.failed_login_count = (user.failed_login_count or 0) + 1
        if user.failed_login_count >= FAILED_LOGIN_LIMIT:
            user.locked_until = datetime.now(UTC) + timedelta(seconds=LOCKOUT_WINDOW_SECONDS)
        await self.session.flush()

    # ------------------------------------------------------------------ #
    # Refresh (with rotation + family revocation on reuse)
    # ------------------------------------------------------------------ #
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
        if user.locked_until and user.locked_until > datetime.now(UTC):
            raise UnauthorizedError("Account is locked")
        rt.revoked_at = datetime.now(UTC)
        new_token = self._issue_refresh(user.id, family_id=rt.family_id)
        await self.session.flush()
        return user, new_token

    async def logout(self, token: str) -> None:
        token_hash = hash_token(token)
        rt = await self._tokens.get_by_hash(token_hash)
        if rt:
            await self._revoke_family(rt.family_id)

    # ------------------------------------------------------------------ #
    # Password reset
    # ------------------------------------------------------------------ #
    async def request_password_reset(self, email: str) -> None:
        """Issue (or re-issue) a single-use password-reset token.

        Always succeeds (even for unknown emails) to avoid user enumeration.
        The token is never returned to the caller — it is delivered out-of-band
        (email).  Here we store the hash and log delivery for audit.
        """
        norm = _normalise_email(email)
        user = await self._users.get_by_email(norm)
        if user is None:
            return  # deliberately silent

        # Revoke any prior unexpired tokens for this user.
        await self._resets.revoke_all_for_user(user.id)

        raw_token = generate_token()
        token_hash = hash_token(raw_token)
        row = PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=datetime.now(UTC) + timedelta(seconds=RESET_TTL_SECONDS),
        )
        self.session.add(row)
        await self.session.flush()
        # Out-of-band delivery hook (email/SMS) would go here.  For audit we log
        # that a token was generated; the raw value never touches a log.
        from app.core.logging import get_logger

        get_logger(__name__).info(
            "password_reset_token_issued user_id=%s", user.id
        )
        # Dev-only escape hatch so the reset flow can be exercised end-to-end
        # without an email provider.  Never returned in production.
        if settings.debug:
            return raw_token
        return None

    async def confirm_password_reset(self, token: str, new_password: str) -> User:
        """Consume a single-use reset token and set the new password."""
        self._require_strong_password(new_password)
        token_hash = hash_token(token)
        rt = await self._resets.get_by_hash(token_hash)
        if rt is None or not rt.is_valid:
            raise GoneError("Invalid or expired password-reset token")

        user = await self._users.get_by_id(rt.user_id)
        if user is None:
            raise GoneError("User no longer exists")

        # Mark token used + revoke all reset tokens for the user.
        rt.used_at = datetime.now(UTC)
        await self._resets.revoke_all_for_user(user.id)

        user.password_hash = hash_password(new_password)
        user.password_changed_at = datetime.now(UTC)
        user.failed_login_count = 0
        user.locked_until = None
        await self.session.flush()

        # Invalidate all existing refresh sessions so the attacker's sessions die.
        await self._tokens.revoke_all_for_user(user.id)
        await self.session.flush()
        return user

    # ------------------------------------------------------------------ #
    # Helpers
    # ------------------------------------------------------------------ #
    @staticmethod
    def _require_strong_password(password: str) -> None:
        if len(password) < 8:
            raise UnauthorizedError("Password must be at least 8 characters")
        if len(password) > 128:
            raise UnauthorizedError("Password is too long")
        has_letter = any(c.isalpha() for c in password)
        has_digit = any(c.isdigit() for c in password)
        if not (has_letter and has_digit):
            raise UnauthorizedError("Password must contain both letters and digits")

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

    async def _revoke_family(self, family_id: str) -> None:
        await self._tokens.revoke_family(family_id)

    def make_access_token(self, user: User) -> str:
        return create_access_token(user.id, user.email)
