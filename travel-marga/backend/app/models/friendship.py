"""Friendships and direct messages (privacy-first friend connection system)."""

from __future__ import annotations

from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, created_at_column, id_column, updated_at_column

if TYPE_CHECKING:
    from app.models.traveler_profiles import TravelerProfile


class Friendship(Base):
    """A friend relationship between two users.

    One row per unordered pair ``(requester_id, addressee_id)``. ``status``
    moves ``pending`` -> ``accepted``/``declined`` when the addressee responds.
    If a pending request already exists in the opposite direction, the new
    request auto-accepts (mutual-accept direct chat).

    All relationships use ``lazy="raise"`` so accidental lazy-loading on an
    async session raises immediately instead of surfacing a
    ``MissingGreenlet`` 500. Consumers must use explicit ``selectinload``
    or separate ``await db.get(TravelerProfile, ...)`` queries.
    """

    __tablename__ = "friendships"

    id: Mapped[str] = id_column()
    requester_id: Mapped[str] = mapped_column(
        ForeignKey("traveler_profiles.user_id"), index=True, nullable=False
    )
    addressee_id: Mapped[str] = mapped_column(
        ForeignKey("traveler_profiles.user_id"), index=True, nullable=False
    )
    status: Mapped[str] = mapped_column(default="pending", nullable=False)
    created_at = created_at_column()
    updated_at = updated_at_column()

    requester_profile: Mapped["TravelerProfile"] = relationship(
        "TravelerProfile",
        foreign_keys=[requester_id],
        lazy="raise",
        overlaps="friendships_as_requester",
    )
    addressee_profile: Mapped["TravelerProfile"] = relationship(
        "TravelerProfile",
        foreign_keys=[addressee_id],
        lazy="raise",
        overlaps="friendships_as_addressee",
    )

    __table_args__ = (
        UniqueConstraint(
            "requester_id", "addressee_id", name="uq_friendships_requester_addressee"
        ),
        CheckConstraint(
            status.in_(("pending", "accepted", "declined")),
            name="chk_friendships_status",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<Friendship {self.requester_id} -> {self.addressee_id} "
            f"({self.status})>"
        )


class DirectMessage(Base):
    """A 1-on-1 message exchanged only between accepted friends.

    Read/write is gated by an accepted friendship in the application layer.

    All relationships use ``lazy="raise"`` so accidental lazy-loading on an
    async session raises immediately instead of surfacing a
    ``MissingGreenlet`` 500. Consumers must use explicit ``selectinload``
    or separate ``await db.get(TravelerProfile, ...)`` queries.
    """

    __tablename__ = "direct_messages"

    id: Mapped[str] = id_column()
    sender_id: Mapped[str] = mapped_column(
        ForeignKey("traveler_profiles.user_id"), index=True, nullable=False
    )
    recipient_id: Mapped[str] = mapped_column(
        ForeignKey("traveler_profiles.user_id"), index=True, nullable=False
    )
    body: Mapped[str] = mapped_column(nullable=False)
    created_at = created_at_column()

    sender_profile: Mapped["TravelerProfile"] = relationship(
        "TravelerProfile",
        foreign_keys=[sender_id],
        lazy="raise",
        overlaps="direct_messages_as_sender",
    )
    recipient_profile: Mapped["TravelerProfile"] = relationship(
        "TravelerProfile",
        foreign_keys=[recipient_id],
        lazy="raise",
        overlaps="direct_messages_as_recipient",
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<DirectMessage {self.sender_id} -> {self.recipient_id}>"
