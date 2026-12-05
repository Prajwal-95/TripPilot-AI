"""Refresh tokens (single-use, rotated on refresh, grouped into families).

A *family* is the chain of tokens issued from a single login.  Every rotation
copies ``family_id`` forward.  If a previously-revoked token in a family is
presented again (replay attack), the ENTIRE family is revoked so all descendants
are invalidated too.
"""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import datetime

from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, id_column, ts_column


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[str] = id_column()
    user_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    family_id: Mapped[str] = mapped_column(Uuid(as_uuid=False), index=True, nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    expires_at: Mapped[datetime] = ts_column()
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    @property
    def is_revoked(self) -> bool:
        return self.revoked_at is not None

    @property
    def is_expired(self) -> bool:
        return self.expires_at < datetime.now(self.expires_at.tzinfo)
