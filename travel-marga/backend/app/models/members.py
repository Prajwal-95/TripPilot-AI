"""Trip membership (owner / editor / viewer)."""

from __future__ import annotations
from sqlalchemy import Uuid

from enum import StrEnum

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    created_at_column,
    enum_type,
    id_column,
    updated_at_column,
)


class MemberRole(StrEnum):
    OWNER = "owner"
    EDITOR = "editor"
    VIEWER = "viewer"

    @classmethod
    def hierarchy(cls) -> dict[MemberRole, int]:
        return {cls.OWNER: 3, cls.EDITOR: 2, cls.VIEWER: 1}


class TripMember(Base):
    __tablename__ = "trip_members"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    role: Mapped[MemberRole] = mapped_column(
        enum_type(MemberRole), nullable=False, default=MemberRole.EDITOR
    )
    calendar_token: Mapped[str | None] = mapped_column(
        String(64), nullable=True, unique=True, index=True
    )
    created_at = created_at_column()
    updated_at = updated_at_column()

    def __repr__(self) -> str:  # pragma: no cover
        return f"<TripMember {self.trip_id} {self.user_id} {self.role.value}>"
