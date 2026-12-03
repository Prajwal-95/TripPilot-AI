"""Emergency contact directory per trip (country codes, hospitals, embassy)."""

from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy import JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    fk_column,
    id_column,
    ts_column,
)


class EmergencyDirectory(Base):
    __tablename__ = "emergency_directories"

    id: Mapped[str] = id_column()
    trip_id: Mapped[str] = fk_column("trips.id")
    country_code: Mapped[str] = mapped_column(String(2), nullable=False, default="US")
    police_number: Mapped[str] = mapped_column(String(20), nullable=False, default="911")
    ambulance_number: Mapped[str] = mapped_column(String(20), nullable=False, default="911")
    fire_number: Mapped[str] = mapped_column(String(20), nullable=False, default="911")
    general_emergency: Mapped[str | None] = mapped_column(String(20), nullable=True)
    nearest_hospital_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    nearest_hospital_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    nearest_hospital_phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    embassy_info: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at = ts_column()
    updated_at = ts_column()

    __table_args__ = (
        sa.UniqueConstraint("trip_id", name="uq_emergency_directory_trip"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<EmergencyDirectory {self.trip_id} country={self.country_code}>"