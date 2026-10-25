"""Security helpers: password hashing, JWT, refresh token hashing.

Password hashing uses argon2id via ``argon2-cffi`` (the recommended winner in
the PRD).  ``passlib`` is intentionally NOT used: its bcrypt wrapper is the
thing that broke in M1 and argon2 has no external system dependencies.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core import config as _cfg

# A single module-level hasher so we don't rebuild the low-level context per call.
_hasher = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
)


def _settings() -> Any:
    """Return the current settings object (so test monkeypatching is honoured)."""
    return _cfg.settings


def hash_password(plain: str) -> str:
    """Return an argon2id hash string suitable for storing in the DB."""
    return _hasher.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    """Constant-ish-time verify; returns False on any mismatch / bad hash."""
    try:
        return _hasher.verify(hashed, plain)
    except (VerificationError, InvalidHashError, TypeError, ValueError):
        return False


def create_access_token(
    user_id: str,
    email: str,
    *,
    extra_claims: dict[str, Any] | None = None,
) -> str:
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": user_id,
        "email": email,
        "iat": now,
        "exp": now + timedelta(seconds=_settings().access_token_ttl_seconds),
        "type": "access",
    }
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, _settings().secret_key, algorithm="HS256")


def decode_access_token(token: str) -> dict[str, Any] | None:
    try:
        return jwt.decode(
            token,
            _settings().secret_key,
            algorithms=["HS256"],
            options={"require": ["exp", "iat", "sub", "type"]},
        )
    except jwt.PyJWTError:
        return None


def hash_token(token: str) -> str:
    """SHA-256 of the raw token so the DB never stores plaintext.

    Generic name used for both refresh tokens and invite tokens.
    """
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def constant_time_eq(a: str, b: str) -> bool:
    """HMAC-based constant-time string comparison (defence in depth)."""
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def generate_token() -> str:
    return secrets.token_urlsafe(48)
