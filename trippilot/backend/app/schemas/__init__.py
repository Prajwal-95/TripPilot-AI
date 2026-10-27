"""Pydantic v2 schemas for the API."""

from __future__ import annotations

from app.schemas.auth import (  # noqa: F401
    LoginRequest,
    LogoutRequest,
    RegisterRequest,
    RegisterResponse,
    TokenResponse,
    UserResponse,
)
from app.schemas.expense import (  # noqa: F401
    AddExpenseRequest,
    ExpenseResponse,
    ExpenseSplitItem,
    SettlementTransfer,
    SettleResponse,
)
from app.schemas.itinerary import (  # noqa: F401
    ActivityCreateRequest,
    ActivityMoveRequest,
    ActivityResponse,
    ActivityUpdateRequest,
    AuditEntryResponse,
    DayCreateRequest,
    DayReorderRequest,
    DayResponse,
    DayUpdateRequest,
    ItineraryResponse,
    ItineraryVersionResponse,
    RouteSummary,
)
from app.schemas.job import JobResponse  # noqa: F401
from app.schemas.member import (  # noqa: F401
    AcceptInviteRequest,
    InviteAcceptResponse,
    InviteCreateRequest,
    MemberResponse,
    MemberRoleUpdate,
)
from app.schemas.trip import (  # noqa: F401
    CreateTripRequest,
    Preferences,
    TripResponse,
    UpdateTripRequest,
)
