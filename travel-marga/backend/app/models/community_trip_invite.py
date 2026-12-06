"""Published community trip invites (real user-published trips).

A row is upserted whenever a host posts a ``trip_invite`` to the community.
The dashboard reads these (newest first) to surface real trips above the
built-in demo templates.
"""

from __future__ import annotations
from sqlalchemy import Uuid

from sqlalchemy import BigInteger, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    fk_column,
    id_column,
    updated_at_column,
)


class CommunityTripInvite(Base):
    __tablename__ = "community_trip_invites"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    owner_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), nullable=False, index=True
    )
    owner_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    title: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    destination: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    start_date: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    end_date: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    travelers: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    budget_minor: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    currency: Mapped[str] = mapped_column(String(10), nullable=False, default="INR")
    group_preference: Mapped[str] = mapped_column(
        String(20), nullable=False, default="both"
    )
    custom_message: Mapped[str] = mapped_column(String(5000), nullable=False, default="")
    created_at = created_at_column()
    updated_at = updated_at_column()

    def __repr__(self) -> str:  # pragma: no cover
        return f"<CommunityTripInvite {self.id} {self.trip_id}>"