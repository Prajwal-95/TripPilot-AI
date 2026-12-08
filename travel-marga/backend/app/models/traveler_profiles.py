"""Verified traveler profile + trust badges (public card)."""

from __future__ import annotations

from sqlalchemy import Boolean, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, id_column, updated_at_column


class TravelerProfile(Base):
    __tablename__ = "traveler_profiles"

    user_id: Mapped[str] = id_column()
    display_name: Mapped[str] = mapped_column(String(255), nullable=False)
    # avatar_url holds either a remote URL or a compressed ``data:image/...``
    # data-URI (canvas-resized JPEG/WebP, ~25-45 KB). Use TEXT so large base64
    # payloads persist in Postgres without truncation.
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    home_city: Mapped[str | None] = mapped_column(String(255), nullable=True)
    gender: Mapped[str | None] = mapped_column(String(32), nullable=True)
    travel_styles: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    languages: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    emergency_contact_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_email_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_phone_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_id_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at = updated_at_column()

    def __repr__(self) -> str:  # pragma: no cover
        return f"<TravelerProfile {self.user_id} {self.display_name!r}>"
