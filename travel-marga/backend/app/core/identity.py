"""Best-effort user identity resolution that never crashes on ``public.users``.

The live Supabase database has **no** ``public.users`` table — user identity
(``id``, ``email``, ``display_name``) comes from the verified JWT
(``current_user`` / Supabase Auth). Extended, editable profile fields live in
``public.traveler_profiles``.

Resolution order (all DB lookups are best-effort and swallow
:class:`SQLAlchemyError`):

1. JWT claims / ``user_metadata`` (no DB hit).
2. ``public.traveler_profiles`` (the live source of truth).
3. ``public.users`` — the legacy SQLAlchemy table. It exists in the test
   database but **not** in live Supabase; the lookup is wrapped in
   ``try/except SQLAlchemyError`` so a missing table degrades gracefully
   instead of raising ``relation "users" does not exist``.

Because every ``users`` access is guarded, no endpoint can ever crash with
``relation "users" does not exist`` while tests that seed ``User`` rows still
resolve real display names.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.models.traveler_profiles import TravelerProfile
from app.models.users import User

logger = get_logger(__name__)


def _first_nonempty(*values: Any) -> str | None:
    """Return the first value that is a non-empty string after stripping."""
    for value in values:
        if value is None:
            continue
        text = str(value).strip()
        if text:
            return text
    return None


def _current_user_id(current_user: Mapping[str, Any] | None) -> str | None:
    if not current_user:
        return None
    return _first_nonempty(current_user.get("id"), current_user.get("user_id"))


def identity_from_token(
    current_user: Mapping[str, Any] | None,
) -> tuple[str | None, str | None]:
    """Return ``(display_name, email)`` derived purely from JWT claims/metadata.

    Checks the top-level ``display_name`` claim first, then the common
    ``user_metadata`` keys Supabase sets (``display_name``, ``full_name``,
    ``name``, ``preferred_username``). Never touches the database.
    """
    if not current_user:
        return None, None
    email = _first_nonempty(current_user.get("email"))
    metadata = current_user.get("user_metadata") or {}
    if not isinstance(metadata, Mapping):
        metadata = {}
    display_name = _first_nonempty(
        current_user.get("display_name"),
        metadata.get("display_name"),
        metadata.get("full_name"),
        metadata.get("name"),
        metadata.get("preferred_username"),
    )
    return display_name, email


async def resolve_identity(
    session: AsyncSession | None,
    current_user: Mapping[str, Any] | None,
    user_id: str | None = None,
) -> tuple[str, str | None]:
    """Resolve ``(display_name, email)`` defensively.

    Resolution order: JWT metadata → best-effort ``traveler_profiles`` →
    best-effort ``users`` (legacy; absent in live Supabase) → email local-part →
    ``user_id`` → ``"Traveler"``. Every DB lookup swallows
    :class:`SQLAlchemyError` so a missing table degrades gracefully.
    """
    display_name, email = identity_from_token(current_user)
    resolved_id = user_id or _current_user_id(current_user)

    if session is not None and resolved_id and not display_name:
        try:
            profile = await session.get(TravelerProfile, resolved_id)
            if profile is not None:
                display_name = _first_nonempty(profile.display_name)
        except SQLAlchemyError as exc:  # table missing / DB not ready
            logger.debug(
                "traveler_profiles lookup skipped user_id=%s error=%s",
                resolved_id,
                exc,
            )

    # Legacy fallback: the SQLAlchemy ``users`` table exists in tests but not in
    # live Supabase. Guarded so a missing table never raises.
    if session is not None and resolved_id and not display_name:
        try:
            db_user = await session.get(User, resolved_id)
            if db_user is not None:
                display_name = _first_nonempty(
                    getattr(db_user, "display_name", None)
                )
                if not email:
                    email = _first_nonempty(getattr(db_user, "email", None))
        except SQLAlchemyError as exc:
            logger.debug("users lookup skipped user_id=%s error=%s", resolved_id, exc)

    if not display_name and email:
        display_name = email.split("@")[0]
    if not display_name and resolved_id:
        display_name = resolved_id

    return display_name or "Traveler", email


async def display_name_map(
    session: AsyncSession | None,
    current_user: Mapping[str, Any] | None,
    user_ids: Sequence[str],
) -> dict[str, str]:
    """Best-effort ``user_id -> display_name`` map for a set of ids.

    The current user's own name comes from the token; everyone else is enriched
    from ``traveler_profiles`` then (best-effort) the legacy ``users`` table.
    Every DB lookup swallows :class:`SQLAlchemyError`. Ids without a resolvable
    name fall back to the id itself.
    """
    ordered_ids = [uid for uid in dict.fromkeys(user_ids) if uid]
    result: dict[str, str] = {}

    own_id = _current_user_id(current_user)
    own_name, _ = identity_from_token(current_user)
    if own_id and own_name:
        result[own_id] = own_name

    remaining = [uid for uid in ordered_ids if uid not in result]
    if session is not None and remaining:
        try:
            rows = (
                await session.execute(
                    select(TravelerProfile).where(TravelerProfile.user_id.in_(remaining))
                )
            ).scalars().all()
            for profile in rows:
                name = _first_nonempty(profile.display_name)
                if name:
                    result[profile.user_id] = name
        except SQLAlchemyError as exc:
            logger.debug("traveler_profiles bulk lookup skipped error=%s", exc)

    # Legacy fallback: the ``users`` table (present in tests, absent in live).
    remaining = [uid for uid in ordered_ids if uid not in result]
    if session is not None and remaining:
        try:
            rows = (
                await session.execute(
                    select(User.id, User.display_name, User.email).where(
                        User.id.in_(remaining)
                    )
                )
            ).all()
            for uid, display_name, email in rows:
                name = _first_nonempty(display_name) or (
                    email.split("@")[0] if email else None
                )
                if name:
                    result[uid] = name
        except SQLAlchemyError as exc:
            logger.debug("users bulk lookup skipped error=%s", exc)

    for uid in ordered_ids:
        result.setdefault(uid, uid)
    return result