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
from app.schemas.booking import (  # noqa: F401
    BookingCreateRequest,
    BookingResponse,
    BookingUpdateRequest,
    ParseBookingRequest,
    ParsedBookingPreview,
)
from app.schemas.calendar import CalendarTokenResponse  # noqa: F401
from app.schemas.document_vault import (  # noqa: F401
    DocumentVaultCreateRequest,
    DocumentVaultResponse,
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
from app.schemas.join_request import (  # noqa: F401
    JoinRequestAction,
    JoinRequestCreate,
    JoinRequestList,
    JoinRequestResponse,
)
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
    TripListResponse,
    TripPageResponse,
    TripResponse,
    UpdateTripRequest,
)
from app.schemas.message import (  # noqa: F401
    MessageCreateRequest,
    MessageResponse,
    MessageUpdateRequest,
)
from app.schemas.user import (  # noqa: F401
    UserProfileOut,
    UserProfileUpdate,
)
from app.schemas.comment import (  # noqa: F401
    CommentCreateRequest,
    CommentResponse,
    ReactionAggItem,
    ReactionAggResponse,
    ReactionToggleRequest,
    ReactionToggleResponse,
)
from app.schemas.community import (  # noqa: F401
    CommunityMessageCreateRequest,
    CommunityMessageResponse,
    TripApplicationActionRequest,
    TripApplicationCreateRequest,
    TripApplicationResponse,
)
from app.schemas.vote import (  # noqa: F401
    VoteLeaderboardItem,
    VoteLeaderboardResponse,
    VoteRequest,
    VoteResponse,
    VoteSummaryResponse,
)
from app.schemas.notification import (  # noqa: F401
    NotificationListResponse,
    NotificationResponse,
)
from app.schemas.budget import (  # noqa: F401
    BudgetCategoryCreateRequest,
    BudgetCategoryResponse,
    BudgetCategoryUpdateRequest,
    BudgetSummaryResponse,
    ExpenseUpdateRequest,
    SetBudgetRequest,
    SpendingTimelineItem,
    SpendingTimelineResponse,
)
from app.schemas.packing import (  # noqa: F401
    PackingItemBulkCreateRequest,
    PackingItemCreateRequest,
    PackingItemResponse,
    PackingItemUpdateRequest,
    PackingSummaryResponse,
)
from app.schemas.emergency import (  # noqa: F401
    EmergencyDirectoryOut,
    EmergencyDirectoryUpdate,
    SafetyProfileCreateUpdate,
    SafetyProfileGroupCard,
    SafetyProfileOut,
)
from app.schemas.weather import (  # noqa: F401
    CopilotAskRequest,
    CopilotAskResponse,
    DaySwapRequest,
    DaySwapResponse,
    OptimizeRequest,
    OptimizeResponse,
    WeatherConflictOut,
    WeatherConflictsResponse,
    WeatherForecastOut,
    WeatherForecastResponse,
)
