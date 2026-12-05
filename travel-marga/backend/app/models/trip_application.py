"""Trip join applications (applicant -> host)."""

from __future__ import annotations
from sqlalchemy import Uuid

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, String, Text, CheckConstraint, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, created_at_column, id_column, updated_at_column


class TripApplication(Base):
    __tablename__ = "trip_applications"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True
    )
    applicant_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False), nullable=False, index=True
    )
    applicant_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    applicant_email: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    intro_message: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending", server_default="pending"
    )
    created_at = created_at_column()
    updated_at = updated_at_column()

    __table_args__ = (
        CheckConstraint(
            status.in_(["pending", "accepted", "declined"]),
            name="trip_applications_status_check",
        ),
        UniqueConstraint("trip_id", "applicant_id", name="uq_trip_applications_trip_applicant"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<TripApplication {self.id} trip={self.trip_id} applicant={self.applicant_id} status={self.status}>"
