"""API v1 router: mounts all /api/v1 sub-routers."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.auth import router as auth_router
from app.api.v1.bookings import router as bookings_router
from app.api.v1.budget import router as budget_router
from app.api.v1.calendar import router as calendar_router
from app.api.v1.calendar import calendar_feed_router as calendar_feed_router
from app.api.v1.community import router as community_router
from app.api.v1.comments import router as comments_router
from app.api.v1.copilot import router as copilot_router
from app.api.v1.export import router as export_router
from app.api.v1.emergency import router as emergency_router
from app.api.v1.expenses import router as expenses_router
from app.api.v1.generation import router as generation_router
from app.api.v1.invites import router as invites_router
from app.api.v1.itinerary import router as itinerary_router
from app.api.v1.join_requests import router as join_requests_router
from app.api.v1.members import router as members_router
from app.api.v1.messages import router as messages_router
from app.api.v1.notifications import router as notifications_router
from app.api.v1.packing import router as packing_router
from app.api.v1.trips import router as trips_router
from app.api.v1.users import router as users_router
from app.api.v1.vault import router as vault_router
from app.api.v1.votes import router as votes_router
from app.api.v1.websocket import router as websocket_router

# New advanced suites
from app.api.v1.settlements import router as settlements_router
from app.api.v1.transit import router as transit_router
from app.api.v1.sync import router as sync_router
from app.api.v1.marketplace import router as marketplace_router
from app.api.v1.photos import router as photos_router
from app.api.v1.wrapped import router as wrapped_router
from app.api.v1.quests import router as quests_router
from app.api.v1.polls import router as polls_router
from app.api.v1.subscriptions import router as subscriptions_router

router = APIRouter(prefix="/api/v1")
router.include_router(auth_router, prefix="/auth", tags=["auth"])
router.include_router(trips_router, prefix="/trips", tags=["trips"])
router.include_router(itinerary_router, prefix="/trips", tags=["itinerary"])
router.include_router(members_router, prefix="/trips", tags=["members"])
router.include_router(bookings_router, prefix="/trips", tags=["bookings"])
router.include_router(vault_router, prefix="/trips", tags=["vault"])
router.include_router(calendar_router, prefix="/trips", tags=["calendar"])
router.include_router(calendar_feed_router, tags=["calendar-feed"])
router.include_router(expenses_router, prefix="/trips", tags=["expenses"])
router.include_router(budget_router, prefix="/trips", tags=["budget"])
router.include_router(comments_router, prefix="/trips", tags=["comments"])
router.include_router(community_router, tags=["community"])
router.include_router(votes_router, prefix="/trips", tags=["votes"])
router.include_router(packing_router, prefix="/trips", tags=["packing"])
router.include_router(emergency_router, prefix="/trips", tags=["emergency"])
router.include_router(export_router, prefix="/trips", tags=["export"])
router.include_router(copilot_router, prefix="/trips", tags=["copilot"])
router.include_router(invites_router, tags=["invites"])
router.include_router(join_requests_router, tags=["join-requests"])
router.include_router(users_router, tags=["users"])
router.include_router(messages_router, prefix="/trips", tags=["messages"])
router.include_router(notifications_router, tags=["notifications"])
# Generation router defines its own /trips and /generations prefixes
router.include_router(generation_router, tags=["generation"])

# Mount new advanced suites (settlements before expenses to avoid route conflict)
router.include_router(settlements_router, prefix="/trips", tags=["settlements"])
router.include_router(transit_router, prefix="/trips", tags=["transit"])
router.include_router(sync_router, prefix="/trips", tags=["sync"])
router.include_router(marketplace_router, tags=["marketplace"])
router.include_router(photos_router, prefix="/trips", tags=["photos"])
router.include_router(wrapped_router, prefix="/trips", tags=["wrapped"])
router.include_router(quests_router, prefix="/trips", tags=["quests"])
router.include_router(polls_router, prefix="/trips", tags=["polls"])
router.include_router(subscriptions_router, tags=["subscriptions"])
router.include_router(websocket_router, prefix="/ws", tags=["websocket"])

# Private, members-only trip group chat
from app.api.v1.group_chat import router as group_chat_router
router.include_router(group_chat_router, prefix="/trips", tags=["group-chat"])

# Splitwise-style group expense splitter & budget tracker (members only)
from app.api.v1.trip_expenses import router as trip_expenses_router
router.include_router(trip_expenses_router, prefix="/trips", tags=["trip-expenses"])

# Group Polls & Activity Voting (members only)
from app.api.v1.group_polls import router as group_polls_router
router.include_router(group_polls_router, prefix="/trips", tags=["group-polls"])

# AI Smart Packing List & Shared Group Checklist (members only)
from app.api.v1.packing_group import router as packing_group_router
router.include_router(packing_group_router, prefix="/trips", tags=["packing-group"])

# Live Trip Mode & one-tap safety check-ins (members only)
from app.api.v1.live_safety import router as live_safety_router
router.include_router(live_safety_router, prefix="/trips", tags=["live-safety"])

# Verified traveler profiles & trust badges
from app.api.v1.profiles import router as profiles_router
router.include_router(profiles_router, prefix="/profiles", tags=["profiles"])

# Privacy-first friend connections & direct messages
from app.api.v1.friends import router as friends_router
router.include_router(friends_router, tags=["friends"])

# Private follow requests, follower/following counters & strict-owner feed
from app.api.v1 import follows as _follows
router.include_router(_follows.router, tags=["follows"])

# Live destination weather (Open-Meteo, members only)
from app.api.v1.weather import router as live_weather_router
router.include_router(live_weather_router, prefix="/trips", tags=["live-weather"])

# AI Trip Story & Social Caption Generator (members only)
from app.api.v1.trip_story import router as trip_story_router
router.include_router(trip_story_router, prefix="/trips", tags=["trip-story"])

# AI Local Scam, Etiquette & Safety Briefing (members only)
from app.api.v1.safety_briefing import router as safety_briefing_router
router.include_router(safety_briefing_router, prefix="/trips", tags=["safety-briefing"])

# Meetup Point & Live Countdown pin (members read; editors/hosts pin/clear)
from app.api.v1.meetup import router as meetup_router
router.include_router(meetup_router, prefix="/trips", tags=["meetup"])

# AI Local Food & Must-Try Dishes Guide (members only)
from app.api.v1.local_food import router as local_food_router
router.include_router(local_food_router, prefix="/trips", tags=["local-food"])

# AI "Golden Hour & Crowd-Beat" Smart Timing Advisor (members only)
from app.api.v1.timing_advisor import router as timing_advisor_router
router.include_router(timing_advisor_router, prefix="/trips", tags=["timing-advisor"])

# Offline Zero-Signal Survival Pack exporter (members only, zero migrations)
from app.api.v1.survival_pack import router as survival_pack_router
router.include_router(survival_pack_router, prefix="/trips", tags=["survival-pack"])

# Phase A: Presence (mounted under /trips below)
from app.api.v1 import presence

# Phase A: Reactions
from app.api.v1 import reactions
router.include_router(reactions.router, tags=['reactions'])

# Phase A: Journal (trip routes carry their own /trips prefix; entry routes are
# root-level /journal/{entry_id})
from app.api.v1 import journal
router.include_router(journal.router, tags=['journal'])
router.include_router(journal.router_public, tags=['stories'])

# Phase A: Audit (mounted under /trips below)
from app.api.v1 import audit

# Phase C: Templates
from app.api.v1 import templates
router.include_router(templates.router, tags=['templates'])

# Phase C: Notification prefs
from app.api.v1 import notification_prefs
router.include_router(notification_prefs.router, tags=['notifications-prefs'])

# Phase B: Smart packing
from app.api.v1 import packing_smart
router.include_router(packing_smart.router, prefix='/trips', tags=['packing-smart'])

# Phase B: Trip builder
from app.api.v1 import trip_builder
router.include_router(trip_builder.router, tags=['trip-builder'])

# Phase B: Conflicts
from app.api.v1 import conflicts
router.include_router(conflicts.router, prefix='/trips', tags=['conflicts'])

# Phase B: Destination compare
from app.api.v1 import destination_compare
router.include_router(destination_compare.router, tags=['destination-compare'])

# Role tests
from app.api.v1 import role_permissions_test
router.include_router(role_permissions_test.router, prefix='/trips', tags=['role-tests'])

# Presence under /trips prefix
try:
    from app.api.v1 import presence as _presence
    router.include_router(_presence.router, prefix="/trips", tags=["presence"])
except Exception:
    pass

# Reactions are mounted at the app root (so ``/activities/{id}/reactions`` and
# ``/trips/{trip_id}/highlights`` resolve correctly).  Mounting them again under
# the ``/trips`` prefix produced a bogus ``/trips/trips/{trip_id}/highlights``
# route, so only the single root mount above is kept.

# Journal is mounted once at the root above (its trip routes include /trips).

# Ensure audit under trips prefix
try:
    from app.api.v1 import audit as _audit
    router.include_router(_audit.router, prefix='/trips', tags=['audit'])
except Exception:
    pass
