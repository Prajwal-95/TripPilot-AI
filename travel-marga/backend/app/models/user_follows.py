"""Private follow requests (Instagram-style).

One row per ordered pair ``(follower_id, following_id)``. ``status`` moves
``pending`` -> ``accepted``/``declined`` when the followed user responds.

Reads/writes are strictly self-scoped in the application layer (a user can
only act on follows they sent or received), and the live Supabase table is
protected by Row Level Security so nobody can read who follows whom except
``auth.uid() = follower_id OR auth.uid() = following_id`` (see
``supabase/patch_follows.sql``).

Reads/writes use explicit ``select(...)`` queries keyed on ``user_id`` UUIDs
(see ``app/api/v1/follows.py``); there are no ORM relationship declarations
on this model, so SQLAlchemy mapper initialization never depends on
cross-table foreign keys between ``user_follows`` and ``traveler_profiles``.
"""

from __future__ import annotations

from sqlalchemy import CheckConstraint, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, created_at_column, id_column, updated_at_column


class UserFollow(Base):
    """A follow relationship between two users.

    ``follower_id`` sent the request; ``following_id`` is the target being
    followed. ``status`` is ``pending`` until ``following_id`` responds.
    """

    __tablename__ = "user_follows"

    id: Mapped[str] = id_column()
    follower_id: Mapped[str] = mapped_column(
        ForeignKey("traveler_profiles.user_id"), index=True, nullable=False
    )
    following_id: Mapped[str] = mapped_column(
        ForeignKey("traveler_profiles.user_id"), index=True, nullable=False
    )
    status: Mapped[str] = mapped_column(default="pending", nullable=False)
    created_at = created_at_column()
    updated_at = updated_at_column()

    __table_args__ = (
        UniqueConstraint(
            "follower_id", "following_id", name="uq_user_follows_follower_following"
        ),
        CheckConstraint(
            status.in_(("pending", "accepted", "declined")),
            name="chk_user_follows_status",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<UserFollow {self.follower_id} -> {self.following_id} ({self.status})>"
