"""Emergency contact directory + member safety profile schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class EmergencyDirectoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    country_code: str
    police_number: str
    ambulance_number: str
    fire_number: str
    general_emergency: str | None = None
    nearest_hospital_name: str | None = None
    nearest_hospital_address: str | None = None
    nearest_hospital_phone: str | None = None
    embassy_info: list[dict[str, Any]] | None = None
    notes: str | None = None
    created_at: str
    updated_at: str


class EmergencyDirectoryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    country_code: str | None = Field(default=None, min_length=2, max_length=2)
    police_number: str | None = Field(default=None, max_length=20)
    ambulance_number: str | None = Field(default=None, max_length=20)
    fire_number: str | None = Field(default=None, max_length=20)
    general_emergency: str | None = Field(default=None, max_length=20)
    nearest_hospital_name: str | None = Field(default=None, max_length=255)
    nearest_hospital_address: str | None = None
    nearest_hospital_phone: str | None = Field(default=None, max_length=50)
    embassy_info: list[dict[str, Any]] | None = None
    notes: str | None = None


class SafetyProfileCreateUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    blood_type: str | None = Field(default=None, min_length=1, max_length=10)
    allergies: str | None = None
    medications: str | None = None
    medical_conditions: str | None = None
    emergency_contact_name: str = Field(min_length=1, max_length=100)
    emergency_contact_relationship: str = Field(min_length=1, max_length=50)
    emergency_contact_phone: str = Field(min_length=1, max_length=50)
    insurance_provider: str | None = Field(default=None, max_length=100)
    insurance_policy_number: str | None = Field(default=None, max_length=100)
    insurance_contact_phone: str | None = Field(default=None, max_length=50)
    is_shared_with_group: bool = True


class SafetyProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    user_id: str
    blood_type: str | None = None
    allergies: str | None = None
    medications: str | None = None
    medical_conditions: str | None = None
    emergency_contact_name: str
    emergency_contact_relationship: str
    emergency_contact_phone: str
    insurance_provider: str | None = None
    insurance_policy_number: str | None = None
    insurance_contact_phone: str | None = None
    is_shared_with_group: bool
    created_at: str
    updated_at: str


class SafetyProfileGroupCard(BaseModel):
    """Sanitized profile shown to other trip members (no insurance)."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    user_id: str
    display_name: str | None = None
    blood_type: str | None = None
    allergies: str | None = None
    medications: str | None = None
    medical_conditions: str | None = None
    emergency_contact_name: str
    emergency_contact_relationship: str
    emergency_contact_phone: str
    is_shared_with_group: bool
    created_at: str
    updated_at: str