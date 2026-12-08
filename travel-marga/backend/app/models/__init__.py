"""All SQLAlchemy models. Importing this module registers them on Base.metadata."""

from __future__ import annotations

from app.models.activities import Activity  # noqa: F401
from app.models.audit_log import AuditLog  # noqa: F401
from app.models.base import Base  # noqa: F401
from app.models.booking import Booking, BookingStatus, BookingType  # noqa: F401
from app.models.days import Day  # noqa: F401
from app.models.document_vault import DocumentType, DocumentVault  # noqa: F401
from app.models.emergency_directory import EmergencyDirectory  # noqa: F401
from app.models.expense_splits import ExpenseSplit  # noqa: F401
from app.models.expenses import Expense  # noqa: F401
from app.models.generation_jobs import GenerationJob  # noqa: F401
from app.models.invites import Invite  # noqa: F401
from app.models.itinerary_versions import ItineraryVersion  # noqa: F401
from app.models.join_request import JoinRequest, JoinRequestStatus  # noqa: F401
from app.models.member_safety_profile import MemberSafetyProfile  # noqa: F401
from app.models.messages import Message  # noqa: F401
from app.models.members import MemberRole, TripMember  # noqa: F401
from app.models.notification import Notification  # noqa: F401
from app.models.packing_item import PackingItem  # noqa: F401
from app.models.poll_options import TripPollOption  # noqa: F401
from app.models.polls import TripPoll  # noqa: F401
from app.models.quests import TripQuest  # noqa: F401
from app.models.refresh_tokens import RefreshToken  # noqa: F401
from app.models.reaction import Reaction, ReactionTargetType  # noqa: F401
from app.models.receipt_items import ReceiptItem  # noqa: F401
from app.models.sync_log import SyncLog  # noqa: F401
from app.models.trip_photos import TripPhoto  # noqa: F401
from app.models.trips import Trip  # noqa: F401
from app.models.users import User  # noqa: F401
from app.models.vote import Vote  # noqa: F401
from app.models.budget_category import BudgetCategory  # noqa: F401
from app.models.community_message import CommunityMessage  # noqa: F401
from app.models.community_trip_invite import CommunityTripInvite  # noqa: F401
from app.models.comment import Comment, CommentTargetType  # noqa: F401
from app.models.trip_application import TripApplication  # noqa: F401
from app.models.weather_cache import WeatherCache  # noqa: F401
from app.models.activity_reaction import ActivityReaction, ActivityRating  # noqa: F401
from app.models.journal import JournalEntry  # noqa: F401
from app.models.template import TripTemplate  # noqa: F401
from app.models.notification_preference import NotificationPreference  # noqa: F401
from app.models.password_reset_token import PasswordResetToken  # noqa: F401
from app.models.trip_expenses import TripExpense  # noqa: F401
from app.models.trip_expense_splits import TripExpenseSplit  # noqa: F401
from app.models.group_polls import GroupPoll  # noqa: F401
from app.models.group_poll_options import GroupPollOption  # noqa: F401
from app.models.group_poll_votes import GroupPollVote  # noqa: F401
from app.models.trip_packing_items import TripPackingItem  # noqa: F401
from app.models.trip_safety_checkins import TripSafetyCheckin  # noqa: F401
from app.models.trip_live_locations import TripLiveLocation  # noqa: F401
from app.models.trip_meetup_pins import TripMeetupPin  # noqa: F401
from app.models.traveler_profiles import TravelerProfile  # noqa: F401
from app.models.friendship import Friendship, DirectMessage  # noqa: F401
from app.models.user_follows import UserFollow  # noqa: F401

__all__ = [
    "Base",
    "AuditLog",
    "Activity",
    "Booking",
    "BookingType",
    "BookingStatus",
    "Day",
    "DocumentVault",
    "DocumentType",
    "EmergencyDirectory",
    "MemberSafetyProfile",
    "ExpenseSplit",
    "Expense",
    "GenerationJob",
    "Invite",
    "ItineraryVersion",
    "JoinRequest",
    "JoinRequestStatus",
    "Message",
    "MemberRole",
    "TripMember",
    "RefreshToken",
    "Trip",
    "User",
    "CommunityMessage",
    "CommunityTripInvite",
    "Comment",
    "CommentTargetType",
    "TripApplication",
    "Reaction",
    "ReactionTargetType",
    "Vote",
    "Notification",
    "BudgetCategory",
    "PackingItem",
    "WeatherCache",
    "ReceiptItem",
    "TripPhoto",
    "TripQuest",
    "TripPoll",
    "TripPollOption",
    "SyncLog",
    "ActivityReaction",
    "ActivityRating",
    "JournalEntry",
    "TripTemplate",
    "NotificationPreference",
    "PasswordResetToken",
    "TripExpense",
    "TripExpenseSplit",
    "GroupPoll",
    "GroupPollOption",
    "GroupPollVote",
    "TripPackingItem",
    "TripSafetyCheckin",
    "TripLiveLocation",
    "TripMeetupPin",
    "TravelerProfile",
    "Friendship",
    "DirectMessage",
    "UserFollow",
]
