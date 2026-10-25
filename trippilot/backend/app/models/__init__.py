"""All SQLAlchemy models. Importing this module registers them on `Base.metadata`."""

from __future__ import annotations

from app.models.activities import Activity  # noqa: F401
from app.models.audit_log import AuditLog  # noqa: F401
from app.models.base import Base  # noqa: F401
from app.models.days import Day  # noqa: F401
from app.models.expense_splits import ExpenseSplit  # noqa: F401
from app.models.expenses import Expense  # noqa: F401
from app.models.generation_jobs import GenerationJob  # noqa: F401
from app.models.invites import Invite  # noqa: F401
from app.models.itinerary_versions import ItineraryVersion  # noqa: F401
from app.models.members import MemberRole, TripMember  # noqa: F401
from app.models.refresh_tokens import RefreshToken  # noqa: F401
from app.models.trips import Trip  # noqa: F401
from app.models.users import User  # noqa: F401

__all__ = [
    "Base",
    "AuditLog",
    "Activity",
    "Day",
    "ExpenseSplit",
    "Expense",
    "GenerationJob",
    "Invite",
    "ItineraryVersion",
    "MemberRole",
    "TripMember",
    "RefreshToken",
    "Trip",
    "User",
]
