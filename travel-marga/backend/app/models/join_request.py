"""Join requests — strangers ask to join a trip via an invite link."""

from __future__ import annotations

from enum import StrEnum

from sqlalchemy import UniqueConstraint
from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    enum_type,
    fk_column,
    id_column,
    updated_at_column,
)


class JoinRequestStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    CANCELLED = "cancelled"


class JoinRequest(Base):
    __tablename__ = "join_requests"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    user_id: Mapped[str] = fk_column("users.id")
    invite_id: Mapped[str] = fk_column("invites.id")
    status: Mapped[JoinRequestStatus] = mapped_column(
        enum_type(JoinRequestStatus),
        nullable=False,
        default=JoinRequestStatus.PENDING,
    )
    created_at = created_at_column()
    updated_at = updated_at_column()

    __table_args__ = (
        # One request per (trip, user) pair — prevents duplicate pending requests.
        UniqueConstraint("trip_id", "user_id", name="uq_join_requests_trip_user"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<JoinRequest {self.id} {self.trip_id} {self.user_id} {self.status.value}>"