"""Emergency Health & Safety Center service."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.emergency_directory import EmergencyDirectory
from app.models.members import TripMember
from app.models.member_safety_profile import MemberSafetyProfile
from app.models.trips import Trip
from app.models.users import User
from app.schemas.emergency import (
    EmergencyDirectoryUpdate,
    SafetyProfileCreateUpdate,
)

# ---------------------------------------------------------------------------
# ISO country -> (police, ambulance, fire, general_emergency)
# ---------------------------------------------------------------------------

_COUNTRY_EMERGENCY_NUMBERS: dict[str, tuple[str, str, str, str | None]] = {
    "US": ("911", "911", "911", None),
    "CA": ("911", "911", "911", None),
    "MX": ("911", "911", "911", None),
    "UK": ("999", "999", "999", None),
    "GB": ("999", "999", "999", None),
    "IE": ("999", "999", "999", None),
    "AU": ("000", "000", "000", None),
    "NZ": ("111", "111", "111", None),
    "JP": ("110", "119", "119", None),
    "FR": ("17", "15", "18", "112"),
    "DE": ("110", "112", "112", None),
    "IT": ("112", "112", "115", None),
    "ES": ("112", "112", "112", None),
    "PT": ("112", "112", "112", None),
    "NL": ("112", "112", "112", None),
    "BE": ("112", "112", "112", None),
    "AT": ("112", "144", "122", None),
    "CH": ("112", "112", "118", None),
    "PL": ("112", "999", "998", None),
    "GR": ("112", "166", "199", None),
    "CN": ("110", "120", "119", None),
    "KR": ("112", "119", "119", None),
    "IN": ("112", "108", "101", None),
}

_DEFAULT_NUMBERS = ("112", "112", "112", None)


def _numbers_for(country_code: str | None) -> tuple[str, str, str, str | None]:
    if not country_code:
        return _DEFAULT_NUMBERS
    return _COUNTRY_EMERGENCY_NUMBERS.get(country_code.upper(), _DEFAULT_NUMBERS)



class EmergencyService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_or_create_directory(self, trip_id: str) -> EmergencyDirectory:
        result = await self.session.execute(
            select(EmergencyDirectory).where(EmergencyDirectory.trip_id == trip_id)
        )
        directory = result.scalar_one_or_none()
        if directory is not None:
            return directory

        trip = await self.session.get(Trip, trip_id)
        if trip is None or trip.is_deleted:
            raise NotFoundError("Trip not found")

        country_code = self._infer_country_code(trip.destination)
        police, ambulance, fire, general = _numbers_for(country_code)
        directory = EmergencyDirectory(
            trip_id=trip_id,
            country_code=country_code,
            police_number=police,
            ambulance_number=ambulance,
            fire_number=fire,
            general_emergency=general,
        )
        self.session.add(directory)
        await self.session.flush()
        await self.session.refresh(directory)
        return directory

    @staticmethod
    def _infer_country_code(destination: str | None) -> str:
        if not destination:
            return "XX"
        dest = destination.strip()
        upper = dest.upper()
        if upper in _COUNTRY_EMERGENCY_NUMBERS:
            return upper
        tokens = [t for t in upper.replace(",", " ").split() if len(t) == 2 and t.isalpha()]
        for t in tokens:
            if t in _COUNTRY_EMERGENCY_NUMBERS:
                return t
        return "XX"

    async def update_directory(
        self, trip_id: str, data: EmergencyDirectoryUpdate
    ) -> EmergencyDirectory:
        directory = await self.get_or_create_directory(trip_id)
        updates = data.model_dump(exclude_unset=True)
        for field, value in updates.items():
            setattr(directory, field, value)
        await self.session.flush()
        await self.session.refresh(directory)
        return directory

    async def upsert_safety_profile(
        self, trip_id: str, user_id: str, data: SafetyProfileCreateUpdate
    ) -> MemberSafetyProfile:
        await self._ensure_member(trip_id, user_id)
        result = await self.session.execute(
            select(MemberSafetyProfile).where(
                MemberSafetyProfile.trip_id == trip_id,
                MemberSafetyProfile.user_id == user_id,
            )
        )
        profile = result.scalar_one_or_none()
        payload = data.model_dump()
        if profile is None:
            profile = MemberSafetyProfile(trip_id=trip_id, user_id=user_id)
            self.session.add(profile)
        for field, value in payload.items():
            setattr(profile, field, value)
        await self.session.flush()
        await self.session.refresh(profile)
        return profile

    async def get_my_safety_profile(
        self, trip_id: str, user_id: str
    ) -> MemberSafetyProfile | None:
        await self._ensure_member(trip_id, user_id)
        result = await self.session.execute(
            select(MemberSafetyProfile).where(
                MemberSafetyProfile.trip_id == trip_id,
                MemberSafetyProfile.user_id == user_id,
            )
        )
        return result.scalar_one_or_none()

    async def delete_my_safety_profile(self, trip_id: str, user_id: str) -> None:
        profile = await self.get_my_safety_profile(trip_id, user_id)
        if profile is None:
            raise NotFoundError("Safety profile not found")
        await self.session.delete(profile)
        await self.session.flush()

    async def get_group_safety_cards(
        self, trip_id: str, caller_id: str, is_owner: bool
    ) -> list[dict[str, Any]]:
        await self._ensure_member(trip_id, caller_id)
        result = await self.session.execute(
            select(MemberSafetyProfile).where(MemberSafetyProfile.trip_id == trip_id)
        )
        profiles = list(result.scalars().all())

        user_map: dict[str, User] = {}
        if profiles:
            user_ids = list({p.user_id for p in profiles})
            users_result = await self.session.execute(
                select(User).where(User.id.in_(user_ids))
            )
            user_map = {u.id: u for u in users_result.scalars().all()}

        cards: list[dict[str, Any]] = []
        for p in profiles:
            if not is_owner and p.user_id != caller_id and not p.is_shared_with_group:
                continue
            user = user_map.get(p.user_id)
            cards.append(
                {
                    "id": p.id,
                    "trip_id": p.trip_id,
                    "user_id": p.user_id,
                    "display_name": user.display_name if user else None,
                    "blood_type": p.blood_type,
                    "allergies": p.allergies,
                    "medications": p.medications,
                    "medical_conditions": p.medical_conditions,
                    "emergency_contact_name": p.emergency_contact_name,
                    "emergency_contact_relationship": p.emergency_contact_relationship,
                    "emergency_contact_phone": p.emergency_contact_phone,
                    "is_shared_with_group": p.is_shared_with_group,
                    "created_at": p.created_at.isoformat() if p.created_at else "",
                    "updated_at": p.updated_at.isoformat() if p.updated_at else "",
                }
            )
        return cards

    async def _ensure_member(self, trip_id: str, user_id: str) -> TripMember:
        result = await self.session.execute(
            select(TripMember).where(
                TripMember.trip_id == trip_id,
                TripMember.user_id == user_id,
            )
        )
        member = result.scalar_one_or_none()
        if member is None:
            raise NotFoundError("Trip not found")
        return member

def _numbers_for(country_code: str | None) -> tuple[str, str, str, str | None]:
    if not country_code:
        return _DEFAULT_NUMBERS
    return _COUNTRY_EMERGENCY_NUMBERS.get(country_code.upper(), _DEFAULT_NUMBERS)