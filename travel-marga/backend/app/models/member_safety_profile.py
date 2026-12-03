"""Per-member health & safety profile scoped to a single trip."""

from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy import Boolean, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    ts_column,
)


class MemberSafetyProfile(Base):
    __tablename__ = "member_safety_profiles"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    user_id: Mapped[str] = fk_column("users.id")
    blood_type: Mapped[str | None] = mapped_column(String(10), nullable=True)
    allergies: Mapped[str | None] = mapped_column(Text, nullable=True)
    medications: Mapped[str | None] = mapped_column(Text, nullable=True)
    medical_conditions: Mapped[str | None] = mapped_column(Text, nullable=True)
    emergency_contact_name: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    emergency_contact_relationship: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    emergency_contact_phone: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    insurance_provider: Mapped[str | None] = mapped_column(String(100), nullable=True)
    insurance_policy_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    insurance_contact_phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    is_shared_with_group: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at = ts_column()
    updated_at = ts_column()

    __table_args__ = (
        sa.UniqueConstraint("trip_id", "user_id", name="uq_safety_profile_trip_user"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<MemberSafetyProfile trip={self.trip_id} user={self.user_id}>"