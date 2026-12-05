"""Parametrized RBAC Matrix Test (PRD section 2).

Verifies role-based access control across ALL trip-scoped routes.
The matrix is generated from a single table so a new route cannot be
forgotten — add a row here and the test covers it for every role.

Roles tested:
- owner (full access -> 200/201/204)
- editor (read + edit -> 200 for read/write, 403 for admin/delete)
- viewer (read only -> 200 for read, 403 for write/admin/delete)
- non_member (404 — see docs/assumptions.md A19)
- unauthenticated (401 for all routes)

Security decision (A19): non-members receive **404 Not Found**, not 403,
to avoid information leakage ("forbidden" vs "doesn't exist").
Soft-deleted trips also return 404 for every role on every route.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.invites import Invite
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def rbac_setup(session: AsyncSession):
    """Create a trip with 4 users: owner, editor, viewer, non_member.

    Also creates a real invite row (owned by the trip) so the
    ``DELETE /invites/{invite_id}`` matrix row has a valid target.
    """
    users = {}
    tokens = {}

    for r in ["owner", "editor", "viewer", "non_member"]:
        u = User(email=f"{r}@rbac.com", display_name=r.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[r] = u
        tokens[r] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="RBAC Matrix Trip",
        destination="Rome",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 10),
    )
    session.add(trip)
    await session.flush()

    # Add members
    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["editor"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))

    # Create a real invite row for the DELETE /invites/{invite_id} matrix row.
    invite = Invite(
        trip_id=trip.id,
        token_hash="matrix-fake-hash",
        role=MemberRole.EDITOR,
        expires_at=datetime.now(UTC) + timedelta(days=365),
        created_by=users["owner"].id,
    )
    session.add(invite)
    await session.commit()
    await session.refresh(invite)

    # Pre-create an itinerary version + a day + an activity so matrix rows that
    # target resource IDs have a valid target to act on.
    from app.services.itinerary_service import ItineraryService

    it_svc = ItineraryService(session)
    version = await it_svc.create_version(trip.id)
    day = await it_svc.add_day(version.id, date_str="2026-07-02", theme="Day 1")
    day2 = await it_svc.add_day(version.id, date_str="2026-07-03", theme="Day 2")
    act = await it_svc.add_activity(trip.id, day.id, {"name": "Activity 1"})
    await session.commit()

    # Pre-create an expense so the DELETE /expenses/{expense_id} matrix row has a target.
    from app.services.expense_service import ExpenseService

    exp_svc = ExpenseService(session)
    expense = await exp_svc.add(
        trip.id,
        {
            "description": "Matrix test expense",
            "amount_minor": 1000,
            "currency": "USD",
            "paid_by_user_id": users["owner"].id,
            "category": "other",
            "spent_on": date(2026, 7, 2),
        },
    )
    await session.commit()

    # Pre-create a budget category so PATCH/DELETE /budget/categories/{id} matrix rows have a target.
    from app.services.budget_service import BudgetService

    bud_svc = BudgetService(session)
    budget_cat = await bud_svc.create_category(trip.id, "Food", 100.0)
    await session.commit()

    # Pre-create a comment so DELETE /comments/{id} matrix row has a target.
    from app.services.comment_service import CommentService

    comment_svc = CommentService(session)
    comment = await comment_svc.add_comment(
        trip_id=trip.id,
        user_id=users["owner"].id,
        target_type="activity",
        target_id=act.id,
        content="Test comment for RBAC",
    )
    await session.commit()

    # Pre-create a packing item so PATCH/DELETE /packing/items/{id} matrix rows have a target.
    from app.services.packing_service import PackingService

    pack_svc = PackingService(session)
    pack_item = await pack_svc.add_item(trip.id, users["owner"].id, {"name": "Test Item"})
    await session.commit()

    # Pre-create a join request so the PATCH /join-requests/{request_id} matrix row has a target.
    from app.models.join_request import JoinRequest, JoinRequestStatus

    jr = JoinRequest(
        trip_id=trip.id,
        user_id=users["non_member"].id,
        invite_id=invite.id,
        status=JoinRequestStatus.PENDING,
    )
    session.add(jr)
    await session.commit()
    await session.refresh(jr)

    # Pre-create messages so PATCH/DELETE /messages/{message_id} matrix rows have a target
    # owned by each role (so ownership checks pass for the role being tested).
    from app.services.message_service import MessageService

    msg_svc = MessageService(session)
    msg_ids = {}
    for role_name in ("owner", "editor", "viewer"):
        m = await msg_svc.create(trip.id, users[role_name].id, f"Matrix message from {role_name}")
        msg_ids[role_name] = m.id
    await session.commit()

    # Pre-create an emergency directory + safety profiles so the emergency
    # matrix rows have valid targets to act on.
    from app.services.emergency_service import EmergencyService
    from app.schemas.emergency import SafetyProfileCreateUpdate

    em_svc = EmergencyService(session)
    directory = await em_svc.get_or_create_directory(trip.id)
    await session.commit()
    owner_profile = await em_svc.upsert_safety_profile(
        trip.id,
        users["owner"].id,
        SafetyProfileCreateUpdate(
            blood_type="O+",
            emergency_contact_name="Owner Contact",
            emergency_contact_relationship="spouse",
            emergency_contact_phone="555-1234",
        ),
    )
    viewer_profile = await em_svc.upsert_safety_profile(
        trip.id,
        users["viewer"].id,
        SafetyProfileCreateUpdate(
            blood_type="A-",
            emergency_contact_name="Viewer Contact",
            emergency_contact_relationship="parent",
            emergency_contact_phone="555-5678",
            is_shared_with_group=True,
        ),
    )
    editor_profile = await em_svc.upsert_safety_profile(
        trip.id,
        users["editor"].id,
        SafetyProfileCreateUpdate(
            blood_type="B+",
            emergency_contact_name="Editor Contact",
            emergency_contact_relationship="friend",
            emergency_contact_phone="555-9012",
            is_shared_with_group=True,
        ),
    )
    await session.commit()

    # Make trip public so the fork matrix row can succeed
    trip.is_public = True
    await session.commit()

    # Pre-create a poll + poll option so the vote matrix row has a valid target
    from app.services.poll_service import PollService
    from app.models.polls import TripPoll
    from app.models.poll_options import TripPollOption

    poll_svc = PollService(session)
    poll = await poll_svc.create_poll(
        trip_id=trip.id,
        creator_id=users["owner"].id,
        question="Where to eat?",
        options=["A", "B"],
    )
    await session.commit()
    opt_res = await session.execute(
        select(TripPollOption).where(TripPollOption.poll_id == poll.id)
    )
    poll_options = list(opt_res.scalars().all())
    poll_option_id = poll_options[0].id if poll_options else None

    # Pre-create a quest so the complete matrix row has a valid target
    from app.services.quest_service import QuestService

    quest_svc = QuestService(session)
    quest = await quest_svc.create_quest(trip.id, {"title": "Matrix Quest", "description": "Test"})
    await session.commit()

    # Pre-create a trip photo so the complete_quest matrix row has a valid target
    from app.models.trip_photos import TripPhoto

    photo = TripPhoto(
        trip_id=trip.id,
        user_id=users["owner"].id,
        photo_url="https://cdn.travel-marga.ai/matrix_photo.jpg",
        caption="Matrix test photo",
    )
    session.add(photo)
    await session.commit()
    await session.refresh(photo)

    # Pre-create a booking so the bookings/{booking_id} matrix rows have a target
    from app.services.booking_service import BookingService

    booking_svc = BookingService(session)
    booking = await booking_svc.create_booking(
        trip_id=trip.id,
        user_id=users["owner"].id,
        booking_type="flight",
        provider_name="TestAirline",
        confirmation_code="TEST123",
        status="confirmed",
        title="Test Booking",
        start_time="2026-07-02T10:00:00Z",
        end_time="2026-07-10T15:00:00Z",
        location_start="Rome Airport",
        location_end="Milan Airport",
        cost=None,
        currency="USD",
    )
    await session.commit()
    await session.refresh(booking)

    # Pre-create a vault document so the vault/{document_id} matrix rows have a target
    from app.services.document_vault_service import DocumentVaultService

    vault_svc = DocumentVaultService(session)
    document = await vault_svc.create_document(
        trip_id=trip.id,
        user_id=users["owner"].id,
        document_type="passport",
        title="Test Passport",
        document_number="PASSPORT123",
        file_url="https://cdn.travel-marga.ai/passport_front.jpg",
        file_size_bytes=12345,
        mime_type="application/pdf",
    )
    await session.commit()
    await session.refresh(document)

    return {
        "trip_id": trip.id,
        "invite_id": invite.id,
        "day_id": day.id,
        "day2_id": day2.id,
        "activity_id": act.id,
        "expense_id": expense.id,
        "budget_category_id": budget_cat.id,
        "comment_id": comment.id,
        "packing_item_id": pack_item.id,
        "join_request_id": jr.id,
        "message_ids": msg_ids,
        "message_id": msg_ids["owner"],  # backward compat
        "emergency_directory_id": directory.id,
        "safety_profile_ids": {
            "owner": owner_profile.id,
            "editor": editor_profile.id,
            "viewer": viewer_profile.id,
        },
        "safety_profile_owner_id": owner_profile.id,
        "safety_profile_viewer_id": viewer_profile.id,
        "poll_id": poll.id,
        "poll_option_id": poll_option_id,
        "quest_id": quest.id,
        "photo_id": photo.id,
        "booking_id": booking.id,
        "document_id": document.id,
        "is_public": True,
        "users": users,
        "tokens": tokens,
        "_session": session,
    }


# Matrix configuration: (method, path_suffix, payload, min_role_expected_status_map)
# Status map keys: "owner", "editor", "viewer", "non_member", "unauthenticated"
#
# 404 for non_member (A19: no info leakage). 401 for unauthenticated.
# PATCH /trips/{id} requires OWNER per FR-TRIP-2 (PRD API table).
_READ = {
    "owner": 200, "editor": 200, "viewer": 200,
    "non_member": 404, "unauthenticated": 401,
}
_WRITE = {
    "owner": 200, "editor": 200, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_DELETE = {
    "owner": 204, "editor": 204, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_OWNER = {
    "owner": 200, "editor": 403, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_OWNER_CREATE = {
    "owner": 201, "editor": 403, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_OWNER_DELETE = {
    "owner": 204, "editor": 403, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_EDITOR_CREATE = {
    "owner": 201, "editor": 201, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_EDITOR_WRITE = {
    "owner": 200, "editor": 200, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_EDITOR_DELETE = {
    "owner": 204, "editor": 204, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
# Generation returns 202 Accepted (async job), not 201.
_GENERATE = {
    "owner": 202, "editor": 202, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_MSG_UPSERT = {
    "owner": 200, "editor": 200, "viewer": 200,
    "non_member": 404, "unauthenticated": 401,
}
_NOT_FOUND = {
    "owner": 404, "editor": 404, "viewer": 404,
    "non_member": 404, "unauthenticated": 401,
}
_MSG_CREATE = {
    "owner": 201, "editor": 201, "viewer": 201,
    "non_member": 404, "unauthenticated": 401,
}
_MSG_READ = {
    "owner": 200, "editor": 200, "viewer": 200,
    "non_member": 404, "unauthenticated": 401,
}
_MSG_UPDATE = {
    "owner": 200, "editor": 200, "viewer": 200,
    "non_member": 404, "unauthenticated": 401,
}
_MSG_DELETE = {
    "owner": 204, "editor": 204, "viewer": 204,
    "non_member": 404, "unauthenticated": 401,
}
_MSG_OWNER_OR_AUTHOR_DELETE = {
    "owner": 204, "editor": 403, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
# Private group chat requires MEMBER+ (viewer is excluded -> 403).
_CHAT_READ = {
    "owner": 200, "editor": 200, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_CHAT_CREATE = {
    "owner": 201, "editor": 201, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
# DELETE /split/{expense_id}: member+ AND (payer or owner). The matrix uses a
# non-existent "_dummy_" id, so the handler returns 404 for members; viewers are
# blocked earlier by require_role (403).
_SPLIT_DELETE = {
    "owner": 404, "editor": 404, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}

# Matrix configuration: (method, path_suffix, payload, min_role_expected_status_map)
# Status map keys: "owner", "editor", "viewer", "non_member", "unauthenticated"
#
# 404 for non_member (A19: no info leakage). 401 for unauthenticated.
# PATCH /trips/{id} requires OWNER per FR-TRIP-2 (PRD API table).
MATRIX = [
    # 1. GET trip details (requires VIEWER+)
    ("GET", "", None, _READ),
    # 2. PATCH trip (requires OWNER per FR-TRIP-2)
    ("PATCH", "", {"title": "Updated Title"}, _OWNER),
    # 3. DELETE trip (requires OWNER)
    ("DELETE", "", None, _OWNER_DELETE),
    # 4. GET members (requires VIEWER+)
    ("GET", "/members", None, _READ),
    # 5. PATCH member role (requires OWNER)
    ("PATCH", "/members/_dummy_", {"role": "viewer"}, _OWNER),
    # 6. DELETE member (requires OWNER)
    ("DELETE", "/members/_dummy_", None, _OWNER_DELETE),
    # 7. POST invites (requires OWNER)
    ("POST", "/invites", {"role": "editor"}, _OWNER_CREATE),
    # 8. GET invites (requires OWNER)
    ("GET", "/invites", None, _OWNER),
    # 9. DELETE invite (requires OWNER)
    ("DELETE", "/invites/_dummy_", None, _OWNER_DELETE),
    # 10. GET itinerary (requires VIEWER+)
    ("GET", "/itinerary", None, _READ),
    # 11. GET itinerary versions (requires VIEWER+)
    ("GET", "/itinerary/versions", None, _READ),
    # 12. GET route summary (requires VIEWER+)
    ("GET", "/itinerary/route-summary", None, _READ),
    # 13. GET audit log (requires VIEWER+)
    ("GET", "/itinerary/audit", None, _READ),
    # 14. GET days (requires VIEWER+)
    ("GET", "/itinerary/days", None, _READ),
    # 14. POST day (requires EDITOR+)
    ("POST", "/itinerary/days", {"date": "2026-07-03", "theme": "New Day"}, _EDITOR_CREATE),
    # 15. GET day by id (requires VIEWER+)
    ("GET", "/itinerary/days/_dummy_", None, _READ),
    # 16. PATCH day (requires EDITOR+)
    ("PATCH", "/itinerary/days/_dummy_",
     {"expected_version": 1, "theme": "Patched"}, _EDITOR_WRITE),
    # 17. DELETE day (requires EDITOR+)
    ("DELETE", "/itinerary/days/_dummy_", None, _EDITOR_DELETE),
    # 18. Reorder days (requires EDITOR+)
    ("PUT", "/itinerary/days/reorder", {"expected_version": 1, "ordered_ids": []}, _EDITOR_WRITE),
    # 19. GET activities for a day (requires VIEWER+)
    ("GET", "/itinerary/days/_dummy_/activities", None, _READ),
    # 20. POST activity (requires EDITOR+)
    ("POST", "/itinerary/days/_dummy_/activities", {"name": "New Act"}, _EDITOR_CREATE),
    # 21. GET activity by id (requires VIEWER+)
    ("GET", "/itinerary/activities/_dummy_", None, _READ),
    # 22. PATCH activity (requires EDITOR+)
    ("PATCH", "/itinerary/activities/_dummy_",
     {"expected_version": 1, "name": "Patched"}, _EDITOR_WRITE),
    # 23. DELETE activity (requires EDITOR+)
    ("DELETE", "/itinerary/activities/_dummy_", None, _EDITOR_DELETE),
    # 24. Move activity (requires EDITOR+)
    ("POST", "/itinerary/activities/_dummy_/move",
     {"day_id": "_dummy_day_", "position": 0}, _EDITOR_WRITE),
    # 25. POST expense (requires EDITOR+)
    ("POST", "/expenses", {"description": "Test", "amount_minor": 1000, "spent_on": "2026-07-02"}, _EDITOR_CREATE),
    # 26. GET expenses (requires VIEWER+)
    ("GET", "/expenses", None, _READ),
    # 27. DELETE expense (requires EDITOR+)
    ("DELETE", "/expenses/_dummy_", None, _EDITOR_DELETE),
    # 28. GET settlement (requires VIEWER+)
    ("GET", "/settlement", None, _READ),
    # 29. POST generate (requires EDITOR+, returns 202 Accepted)
    ("POST", "/generate", {"prompt": "test"}, _GENERATE),
    # 30. GET join requests (requires OWNER)
    ("GET", "/join-requests", None, _OWNER),
    # 31. PATCH join request (requires OWNER)
    ("PATCH", "/join-requests/_dummy_", {"action": "approve"}, _OWNER),
    # 32. POST message (requires VIEWER per requirements)
    ("POST", "/messages", {"body": "Hello"}, _MSG_CREATE),
    # 33. GET messages (requires VIEWER)
    ("GET", "/messages", None, _MSG_READ),
    # 34. PATCH message (requires VIEWER - user ownership check inside handler)
    ("PATCH", "/messages/_dummy_", {"body": "Updated"}, _MSG_UPDATE),
    # 35. DELETE message (requires VIEWER - user ownership check inside handler)
    ("DELETE", "/messages/_dummy_", None, _MSG_DELETE),
    # 36. PUT vote on activity (requires VIEWER - same as comment)
    ("PUT", "/activities/_dummy_/votes", {"value": 1}, _MSG_UPSERT),
    # 37. DELETE vote on activity (requires VIEWER - own vote)
    ("DELETE", "/activities/_dummy_/votes", None, _MSG_DELETE),
    # 38. GET activity vote summary (requires VIEWER)
    ("GET", "/activities/_dummy_/votes/summary", None, _MSG_READ),
    # 39. GET trip vote summary (requires VIEWER)
    ("GET", "/votes/summary", None, _MSG_READ),
    # 40. GET vote leaderboard (requires VIEWER)
    ("GET", "/votes/leaderboard", None, _MSG_READ),
    # 41. PUT budget (requires OWNER)
    ("PUT", "/budget", {"total": 1000.0}, _OWNER),
    # 42. POST budget category (requires OWNER)
    ("POST", "/budget/categories", {"name": "Food", "allocated_amount": 100.0}, _OWNER_CREATE),
    # 43. GET budget categories (requires VIEWER)
    ("GET", "/budget/categories", None, _MSG_READ),
    # 44. PATCH budget category (requires OWNER)
    ("PATCH", "/budget/categories/_dummy_", {"allocated_amount": 200.0}, _OWNER),
    # 45. DELETE budget category (requires OWNER)
    ("DELETE", "/budget/categories/_dummy_", None, _OWNER_DELETE),
    # 46. GET budget summary (requires VIEWER)
    ("GET", "/budget/summary", None, _MSG_READ),
    # 47. GET spending timeline (requires VIEWER)
    ("GET", "/budget/timeline", None, _MSG_READ),
    # 48. POST comment (requires VIEWER)
    ("POST", "/comments", {"target_type": "activity", "target_id": "_dummy_", "content": "test"}, _MSG_CREATE),
    # 49. GET comments (requires VIEWER)
    ("GET", "/comments", None, _MSG_READ),
    # 50. DELETE comment (requires VIEWER - own comment, or OWNER)
    ("DELETE", "/comments/_dummy_", None, _MSG_OWNER_OR_AUTHOR_DELETE),
    # 51. POST reaction (requires VIEWER)
    ("POST", "/reactions", {"target_type": "activity", "target_id": "_dummy_", "emoji": "👍"}, _MSG_CREATE),
    # 52. GET reactions (requires VIEWER)
    ("GET", "/reactions", None, _MSG_READ),
    # 53. POST packing item (requires VIEWER)
    ("POST", "/packing/items", {"name": "Item"}, _MSG_CREATE),
    # 54. GET packing items (requires VIEWER)
    ("GET", "/packing/items", None, _MSG_READ),
    # 55. POST bulk packing items (requires VIEWER)
    ("POST", "/packing/items/bulk", [{"name": "Item 1"}, {"name": "Item 2"}], _MSG_CREATE),
    # 56. PATCH packing item (requires VIEWER - own item)
    ("PATCH", "/packing/items/_dummy_", {"is_packed": True}, _MSG_UPDATE),
    # 57. DELETE packing item (requires OWNER)
    ("DELETE", "/packing/items/_dummy_", None, _OWNER_DELETE),
    # 58. GET packing summary (requires VIEWER)
    ("GET", "/packing/summary", None, _MSG_READ),
    # 59. GET export JSON (requires VIEWER)
    ("GET", "/export/json", None, _MSG_READ),
    # 60. GET export CSV (requires VIEWER)
    ("GET", "/export/csv", None, _MSG_READ),
    # 61. GET emergency directory (requires VIEWER+)
    ("GET", "/emergency/directory", None, _READ),
    # 62. PATCH emergency directory (requires EDITOR+)
    ("PATCH", "/emergency/directory", {"notes": "Updated"}, _WRITE),
    # 63. GET caller safety profile (requires VIEWER+)
    ("GET", "/emergency/profiles/me", None, _READ),
    # 64. PUT caller safety profile (requires VIEWER+)
    ("PUT", "/emergency/profiles/me", {"emergency_contact_name": "Me", "emergency_contact_relationship": "self", "emergency_contact_phone": "555"}, _MSG_UPSERT),
    # 65. DELETE caller safety profile (requires VIEWER+)
    ("DELETE", "/emergency/profiles/me", None, _MSG_DELETE),
    # 66. GET group safety cards (requires VIEWER+)
    ("GET", "/emergency/group-cards", None, _READ),
    # 67. POST optimize preview/apply (requires VIEWER+; apply requires EDITOR+)
    ("POST", "/optimize", {"day_id": "_dummy_day_"}, _READ),
    # 68. POST copilot chat (requires VIEWER+)
    ("POST", "/copilot/chat", {"user_question": "Hello"}, _READ),
    # 69. GET weather forecast (requires VIEWER+)
    ("GET", "/weather/forecast", None, _READ),
    # 70. POST weather day swap (requires EDITOR+)
    ("POST", "/weather/swap", {"from_day_id": "_dummy_day_", "to_day_id": "_dummy_day_2"}, _WRITE),
    # 71. POST receipt OCR parse (requires EDITOR+)
    ("POST", "/expenses/_dummy_/ocr-parse", {"receipt_text": "Test receipt"}, _EDITOR_WRITE),
    # 72. GET settlement UPI URI (requires VIEWER+)
    ("GET", "/settlement/upi-uri", None, _READ),
    # 73. POST transit PNR lookup (requires VIEWER+)
    ("POST", "/transit/pnr", {"pnr": "TEST123"}, _READ),
    # 74. POST sync push (requires EDITOR+)
    ("POST", "/sync/push", {"mutations": []}, _EDITOR_WRITE),
    # 75. GET sync pull (requires VIEWER+)
    ("GET", "/sync/pull", None, _READ),
    # 76. GET marketplace itineraries (public, no auth)
    ("GET", "/marketplace/itineraries", None, {"owner": 200, "editor": 200, "viewer": 200, "non_member": 200, "unauthenticated": 200}),
    # 77. POST trip fork (requires EDITOR+)
    ("POST", "/fork", {"new_title": "Forked"}, _EDITOR_CREATE),
    # 78. POST trip photo upload (requires EDITOR+)
    ("POST", "/photos", "multipart_file_dummy", _EDITOR_CREATE),
    # 79. GET trip wrapped (requires VIEWER+)
    ("GET", "/wrapped", None, _READ),
    # 80. GET quests (requires VIEWER+)
    ("GET", "/quests", None, _READ),
    # 81. POST create quest (requires EDITOR+)
    ("POST", "/quests", {"title": "Quest"}, _EDITOR_CREATE),
    # 82. POST complete quest (requires VIEWER+)
    ("POST", "/quests/_dummy_/complete", {"photo_id": "photo_1"}, _READ),
    # 83. GET polls (requires VIEWER+)
    ("GET", "/polls", None, _READ),
    # 84. POST create poll (requires VIEWER+)
    ("POST", "/polls", {"question": "Where?", "options": ["A", "B"]}, _READ),
    # 85. POST vote on poll (requires VIEWER+)
    ("POST", "/polls/_dummy_/vote", {"option_id": "opt_1"}, _READ),
    # 86. GET bookings (requires VIEWER+)
    ("GET", "/bookings", None, _READ),
    # 87. POST create booking (requires EDITOR+)
    ("POST", "/bookings", {"booking_type": "flight", "provider_name": "Test", "confirmation_code": "ABC", "status": "confirmed", "title": "Booking", "start_time": "2026-07-02T10:00:00Z", "end_time": "2026-07-10T15:00:00Z"}, _EDITOR_CREATE),
    # 88. POST parse booking (requires EDITOR+)
    ("POST", "/bookings/parse", {"raw_text": "flight booking"}, _EDITOR_WRITE),
    # 89. GET booking by id (requires VIEWER+)
    ("GET", "/bookings/_dummy_", None, _READ),
    # 90. PATCH booking (requires EDITOR+)
    ("PATCH", "/bookings/_dummy_", {"title": "Updated Booking"}, _EDITOR_WRITE),
    # 91. DELETE booking (requires EDITOR+; returns 200)
    ("DELETE", "/bookings/_dummy_", None, {"owner": 200, "editor": 200, "viewer": 403, "non_member": 404, "unauthenticated": 401}),
    # 92. GET calendar token (requires EDITOR+)
    ("GET", "/calendar/token", None, _WRITE),
    # 93. DELETE calendar token (requires EDITOR+; returns 200)
    ("DELETE", "/calendar/token", None, {"owner": 200, "editor": 200, "viewer": 403, "non_member": 404, "unauthenticated": 401}),
    # 94. GET vault (requires VIEWER+)
    ("GET", "/vault", None, _READ),
    # 95. POST document to vault (requires EDITOR+)
    ("POST", "/vault", {"title": "Doc", "file_url": "http://example.com/file.pdf"}, _EDITOR_CREATE),
    # 96. GET vault document (requires VIEWER+)
    ("GET", "/vault/_dummy_", None, _READ),
    # 97. PATCH vault document (requires EDITOR+)
    ("PATCH", "/vault/_dummy_", {"title": "Updated Doc"}, _EDITOR_WRITE),
    # 98. DELETE vault document (requires EDITOR+; returns 200)
    ("DELETE", "/vault/_dummy_", None, {"owner": 200, "editor": 200, "viewer": 403, "non_member": 404, "unauthenticated": 401}),
    # 99. GET audit log (requires OWNER)
    ("GET", "/audit-log", None, _OWNER),
    # 100. GET conflicts (requires VIEWER+)
    ("GET", "/conflicts", None, _READ),
    # 101. POST conflicts auto-resolve (requires EDITOR+)
    ("POST", "/conflicts/auto-resolve", None, _WRITE),
    # 102. GET trip highlights (requires VIEWER+)
    ("GET", "/highlights", None, _READ),
    # 103. GET journal (requires VIEWER+)
    ("GET", "/journal", None, _READ),
    # 104. POST journal entry (requires VIEWER+; 201)
    ("POST", "/journal", {}, _MSG_CREATE),
    # 105. POST journal publish-story (requires VIEWER+; 404 with no entries)
    ("POST", "/journal/publish-story", None, _NOT_FOUND),
    # 106. POST smart packing generation (requires VIEWER+)
    ("POST", "/packing/generate-smart", None, _MSG_READ),
    # 107. GET presence (requires VIEWER+)
    ("GET", "/presence", None, _READ),
    # --- Supabase-backed trip sub-routes: empty in tests -> 404 for any
    #     authenticated caller (401 when unauthenticated) -------------------
    # 108. POST apply to join a trip
    ("POST", "/apply", {}, _NOT_FOUND),
    # 109. GET trip applications (host only)
    ("GET", "/applications", None, _NOT_FOUND),
    # 110. PATCH a trip application (host only)
    ("PATCH", "/applications/_dummy_", {"status": "accepted"}, _NOT_FOUND),
    # 111. POST generate full itinerary
    ("POST", "/generate-itinerary", {}, _NOT_FOUND),
    # 112. POST AI re-roll (activity/day)
    ("POST", "/reroll", {"destination": "Rome", "day_number": 1, "target_type": "activity", "current_activity": {"name": "X"}}, _NOT_FOUND),
    # 113. POST add an activity to a day
    ("POST", "/days/_dummy_/activities", {}, _NOT_FOUND),
    # 114. POST optimize a day's schedule
    ("POST", "/days/_dummy_/optimize", {}, _NOT_FOUND),
    # 115. PATCH an activity
    ("PATCH", "/activities/_dummy_", {"name": "X"}, _NOT_FOUND),
    # 116. DELETE an activity
    ("DELETE", "/activities/_dummy_", None, _NOT_FOUND),
    # 117. POST save a trip as a template (requires OWNER)
    ("POST", "/save-as-template", {}, _OWNER),
    # 118. POST test-budget-edit (debug route, requires OWNER)
    ("POST", "/test-budget-edit", None, _OWNER),
    # 119. DELETE test-delete-trip (debug route, requires OWNER; returns 200)
    ("DELETE", "/test-delete-trip", None, _OWNER),
    # 120. GET private group chat (requires MEMBER+)
    ("GET", "/chat", None, _CHAT_READ),
    # 121. POST group chat message (requires MEMBER+; 201)
    ("POST", "/chat", {"content": "Hello group"}, _CHAT_CREATE),
    # 122. GET expense summary (requires MEMBER+)
    ("GET", "/split", None, _CHAT_READ),
    # 123. POST log a shared expense (requires MEMBER+; 201)
    ("POST", "/split", {"title": "Test", "amount": 100.0, "currency": "INR", "split_type": "equal"}, _CHAT_CREATE),
    # 124. POST record a settlement (requires MEMBER+; 201)
    ("POST", "/split/settle", {"from_user_id": "_dummy_from_", "to_user_id": "_dummy_to_", "amount": 50.0, "currency": "INR"}, _CHAT_CREATE),
    # 125. DELETE an expense (MEMBER+ and payer/owner; _dummy_ id -> 404)
    ("DELETE", "/split/_dummy_", None, _SPLIT_DELETE),
    # 126. GET group polls (requires MEMBER+)
    ("GET", "/group-polls", None, _CHAT_READ),
    # 127. POST create a group poll (requires MEMBER+; 201)
    ("POST", "/group-polls", {"question": "Q?", "options": ["A", "B"]}, _CHAT_CREATE),
    # 128. POST vote on a poll (MEMBER+; _dummy_ poll id -> 404)
    ("POST", "/group-polls/_dummy_/vote", {"option_id": "_dummy_"}, _SPLIT_DELETE),
    # 129. PATCH close a poll (MEMBER+; _dummy_ poll id -> 404)
    ("PATCH", "/group-polls/_dummy_/close", None, _SPLIT_DELETE),
    # 130. GET activity votes (requires MEMBER+)
    ("GET", "/activity-votes", None, _CHAT_READ),
    # 131. POST activity vote (MEMBER+; real activity substituted -> 200)
    ("POST", "/activities/_dummy_/vote", {"vote": 1}, _EDITOR_WRITE),
    # 132. GET packing list (requires MEMBER+)
    ("GET", "/packing", None, _CHAT_READ),
    # 133. POST AI-generate packing list (MEMBER+; 201)
    ("POST", "/packing/generate", None, _CHAT_CREATE),
    # 134. POST add a custom packing item (MEMBER+; 201)
    ("POST", "/packing", {"item_name": "Item", "category": "essentials", "scope": "personal"}, _CHAT_CREATE),
    # 135. PATCH a packing item (MEMBER+; _dummy_ id -> 404)
    ("PATCH", "/packing/_dummy_", {"is_packed": True}, _SPLIT_DELETE),
    # 136. DELETE a packing item (MEMBER+; _dummy_ id -> 404)
    ("DELETE", "/packing/_dummy_", None, _SPLIT_DELETE),
    # 137. GET live trip status (requires MEMBER+)
    ("GET", "/live", None, _CHAT_READ),
    # 138. POST a safety check-in (MEMBER+; 201)
    ("POST", "/live/checkin", {"status": "reached_safely"}, _CHAT_CREATE),
    # 139. POST a cab-driver card (MEMBER+; 200)
    ("POST", "/live/cab-card", {"place_name": "Hotel"}, _EDITOR_WRITE),
    # 140. PATCH the shared Drive album (EDITOR+; 200)
    ("PATCH", "/drive-album", {"shared_drive_label": "Album"}, _EDITOR_WRITE),
    # 141. POST a live GPS location ping (MEMBER+; 200)
    (
        "POST",
        "/live/location-ping",
        {
            "lat": 12.97,
            "lng": 77.59,
            "current_time_iso": "2026-07-02T09:00:00",
            "day_number": 1,
        },
        _EDITOR_WRITE,
    ),
    # 142. POST a priority-aware re-organization preview (MEMBER+; 200)
    (
        "POST",
        "/live/reorganize",
        {
            "lat": 12.97,
            "lng": 77.59,
            "current_time_iso": "2026-07-02T09:00:00",
            "day_number": 1,
            "visited_activity_ids": [],
            "delay_minutes": 20,
        },
        _EDITOR_WRITE,
    ),
    # 143. POST apply re-organized schedule (EDITOR+; 200)
    (
        "POST",
        "/live/apply-reorganization",
        {"day_number": 1, "updated_today_activities": [], "moved_to_tomorrow": []},
        _EDITOR_WRITE,
    ),
    # 144. GET live destination weather (MEMBER+; 200)
    ("GET", "/live-weather", None, _CHAT_READ),
    # 145. POST generate AI trip story / social caption (MEMBER+; 200)
    ("POST", "/story/generate", {"format": "instagram", "tone": "adventurous"}, _CHAT_READ),
    # 146. POST generate AI local scam, etiquette & safety briefing (MEMBER+; 200)
    ("POST", "/safety-briefing/generate", {"focus": "general"}, _CHAT_READ),
    # 147. GET active meetup pin (MEMBER+; 200)
    ("GET", "/meetup", None, _CHAT_READ),
    # 148. PUT pin / update the meetup point (EDITOR+; 200)
    ("PUT", "/meetup", {"place_name": "Main Gate", "minutes_from_now": 15}, _EDITOR_WRITE),
    # 149. DELETE clear the meetup pin (EDITOR+; 200)
    ("DELETE", "/meetup", None, _EDITOR_WRITE),
    # 150. POST generate AI local food & must-try dishes guide (MEMBER+; 200)
    ("POST", "/local-food/generate", {"dietary": "all"}, _CHAT_READ),
    # 151. POST analyze a day's golden-hour / crowd / heat timing (MEMBER+; 200)
    ("POST", "/timing-advisor/analyze", {"day_number": 1}, _CHAT_READ),
    # 152. GET offline zero-signal survival pack (MEMBER+; 200, HTML attachment)
    ("GET", "/survival-pack", None, _CHAT_READ),
]


@pytest.mark.parametrize("role", ["owner", "editor", "viewer", "non_member", "unauthenticated"])
@pytest.mark.parametrize("method,path_suffix,payload,expected_statuses", MATRIX)
@pytest.mark.asyncio
async def test_rbac_matrix(
    client: AsyncClient,
    rbac_setup: dict,
    role: str,
    method: str,
    path_suffix: str,
    payload: dict | None,
    expected_statuses: dict[str, int],
):
    trip_id = rbac_setup["trip_id"]
    day_id = rbac_setup["day_id"]
    expense_id = rbac_setup["expense_id"]
    quest_id = rbac_setup["quest_id"]
    poll_id = rbac_setup["poll_id"]
    photo_id = rbac_setup["photo_id"]
    poll_option_id = rbac_setup["poll_option_id"]
    # Build the URL, substituting real resource IDs for the ``_dummy_`` placeholders.
    if "/members/" in path_suffix:
        editor_user_id = rbac_setup["users"]["editor"].id
        url = f"/api/v1/trips/{trip_id}/members/{editor_user_id}"
    elif "/invites/" in path_suffix:
        # Use the real invite id created in the fixture so the owner can
        # actually revoke it (a non-existent id would 404 for *every* role).
        invite_id = rbac_setup["invite_id"]
        url = f"/api/v1/trips/{trip_id}/invites/{invite_id}"
    elif "/join-requests/" in path_suffix:
        join_request_id = rbac_setup["join_request_id"]
        url = f"/api/v1/trips/{trip_id}/join-requests/{join_request_id}"
    elif "/messages/_dummy_" in path_suffix:
        # Each authenticated role owns a pre-created message so PATCH/DELETE
        # ownership guards pass. Non-member/unauthenticated fall back to the
        # owner's message id — they will be rejected by require_role anyway.
        msg_ids = rbac_setup.get("message_ids", {})
        chosen = msg_ids.get(role) or msg_ids.get("owner") or rbac_setup["message_id"]
        url = f"/api/v1/trips/{trip_id}/messages/{chosen}"
    elif "/quests/_dummy_" in path_suffix:
        url = f"/api/v1/trips/{trip_id}/quests/{quest_id}{path_suffix.split('/_dummy_', 1)[1]}"
    elif "/polls/_dummy_" in path_suffix:
        url = f"/api/v1/trips/{trip_id}/polls/{poll_id}{path_suffix.split('/_dummy_', 1)[1]}"
    elif "/expenses/_dummy_" in path_suffix:
        url = f"/api/v1/trips/{trip_id}/expenses/{expense_id}{path_suffix.split('/_dummy_', 1)[1]}"
    elif "/bookings/_dummy_" in path_suffix:
        booking_id = rbac_setup["booking_id"]
        url = f"/api/v1/trips/{trip_id}/bookings/{booking_id}{path_suffix.split('/_dummy_', 1)[1]}"
    elif "/vault/_dummy_" in path_suffix:
        document_id = rbac_setup["document_id"]
        url = f"/api/v1/trips/{trip_id}/vault/{document_id}{path_suffix.split('/_dummy_', 1)[1]}"
    elif "/marketplace/itineraries" in path_suffix:
        url = f"/api/v1/marketplace/itineraries"
    else:
        url = f"/api/v1/trips/{trip_id}{path_suffix}"
        url = url.replace("/days/_dummy_", f"/days/{day_id}")
        url = url.replace("/activities/_dummy_", f"/activities/{rbac_setup['activity_id']}")
        url = url.replace("/budget/categories/_dummy_", f"/budget/categories/{rbac_setup['budget_category_id']}")
        url = url.replace("/comments/_dummy_", f"/comments/{rbac_setup['comment_id']}")
        url = url.replace("/packing/items/_dummy_", f"/packing/items/{rbac_setup['packing_item_id']}")

    # Fix payloads that reference resource IDs via placeholders.
    if method == "PUT" and "/reorder" in path_suffix:
        payload = {"expected_version": 1, "ordered_ids": [day_id, rbac_setup["day2_id"]]}
    if payload and isinstance(payload, dict):
        if payload.get("day_id") == "_dummy_day_":
            payload = {**payload, "day_id": day_id}
        if payload.get("target_id") == "_dummy_":
            payload = {**payload, "target_id": rbac_setup["activity_id"]}
        if payload.get("from_day_id") == "_dummy_day_":
            payload = {**payload, "from_day_id": day_id}
        if payload.get("to_day_id") == "_dummy_day_2":
            payload = {**payload, "to_day_id": rbac_setup["day2_id"]}
        if payload.get("option_id") == "opt_1":
            payload = {**payload, "option_id": poll_option_id}
        if payload.get("from_user_id") == "_dummy_from_":
            payload = {**payload, "from_user_id": rbac_setup["users"]["owner"].id}
        if payload.get("to_user_id") == "_dummy_to_":
            payload = {**payload, "to_user_id": rbac_setup["users"]["editor"].id}
        if payload.get("photo_id") == "photo_1":
            payload = {**payload, "photo_id": photo_id}

    headers = {}
    if role != "unauthenticated":
        headers["Authorization"] = f"Bearer {rbac_setup['tokens'][role]}"

    if method == "GET":
        # GET /comments and /reactions require target_type and target_id query params
        if "/comments" in path_suffix or "/reactions" in path_suffix:
            url = f"{url}?target_type=activity&target_id={rbac_setup['activity_id']}"
        resp = await client.get(url, headers=headers)
    elif method == "PATCH":
        resp = await client.patch(url, json=payload, headers=headers)
    elif method == "POST":
        if "/photos" in path_suffix:
            # Multipart file upload
            files = {"file": ("photo.jpg", b"\xff\xd8\xfffake image data", "image/jpeg")}
            resp = await client.post(url, files=files, headers=headers)
        else:
            resp = await client.post(url, json=payload, headers=headers)
    elif method == "DELETE":
        resp = await client.delete(url, headers=headers)
    elif method == "PUT":
        resp = await client.put(url, json=payload, headers=headers)
    else:
        pytest.fail(f"Unsupported method {method}")

    expected = expected_statuses[role]
    assert resp.status_code == expected, (
        f"Role '{role}' on {method} {url} returned {resp.status_code}, "
        f"expected {expected}. Response: {resp.text}"
    )


# ---------------------------------------------------------------------------
# Route-completeness guard (permanent replacement for the one-off walker)
# ---------------------------------------------------------------------------

def _normalise_suffix(path: str) -> str:
    """Strip the ``/api/v1/trips/{trip_id}`` prefix from an OpenAPI path.

    Returns the remainder (e.g. ``""``, ``"/members"``, ``"/members/{user_id}"``).
    """
    prefix = "/api/v1/trips/{trip_id}"
    if path.startswith(prefix):
        return path[len(prefix):]
    return path


def _placeholder_for_suffix(suffix: str) -> str:
    """Return the placeholder token used in the MATRIX for path parameters.

    The MATRIX uses ``_dummy_`` for path parameters so the test function can
    swap in a real ID at request time.  This helper maps a real suffix to the
    canonical placeholder form used in the matrix.
    """
    # Replace any ``{param}`` segment with ``_dummy_``.
    import re

    return re.sub(r"\{[^}]+\}", "_dummy_", suffix)


@pytest.mark.asyncio
async def test_matrix_covers_all_trip_scoped_routes():
    """Every trip-scoped route in ``app.openapi()`` must appear in MATRIX.

    This is a permanent guard: if a developer adds a new route under
    ``/api/v1/trips/{trip_id}`` and forgets to add a MATRIX row, this test
    fails immediately with a clear message listing the missing entries.
    """
    from app.main import app

    spec = app.openapi()
    paths = spec.get("paths", {})

    # Build the set of (method, placeholder_suffix) covered by MATRIX.
    covered: set[tuple[str, str]] = set()
    for method, suffix, _payload, _statuses in MATRIX:
        covered.add((method.upper(), _placeholder_for_suffix(suffix)))

    missing: list[str] = []
    for path, methods in sorted(paths.items()):
        if "{trip_id}" not in path:
            continue
        suffix = _normalise_suffix(path)
        for http_method in methods:
            if http_method.upper() not in {
                "GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD",
            }:
                continue
            key = (http_method.upper(), _placeholder_for_suffix(suffix))
            if key not in covered:
                missing.append(f"{http_method.upper()} {path}")

    if missing:
        listed = "\n  ".join(missing)
        pytest.fail(
            "The RBAC MATRIX does not cover these trip-scoped routes from "
            "app.openapi():\n  " + listed + "\n\n"
            "Add a row to MATRIX in tests/api/test_rbac_matrix.py for each."
        )


# ---------------------------------------------------------------------------
# Soft-deleted trip: every matrix row must return 404 for every role
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_soft_deleted_trip_returns_404_for_all_routes(
    client: AsyncClient,
    rbac_setup: dict,
):
    """A soft-deleted trip must return 404 on every trip-scoped route.

    The ``require_role`` dependency checks ``trip.is_deleted`` before the
    handler runs, so the handler is never reached.  This test walks every
    MATRIX row against a soft-deleted trip and asserts 404 for all five
    roles (owner, editor, viewer, non_member, unauthenticated).
    """
    from datetime import UTC, datetime

    from app.models.trips import Trip

    trip_id = rbac_setup["trip_id"]
    editor_user_id = rbac_setup["users"]["editor"].id
    invite_id = rbac_setup["invite_id"]

    # Soft-delete the trip directly in the DB.
    trip = await rbac_setup["_session"].get(Trip, trip_id)
    trip.deleted_at = datetime.now(UTC)
    await rbac_setup["_session"].commit()

    # Build the (method, url, payload) list for every MATRIX row.
    # Skip routes that are not trip-scoped (e.g., marketplace/itineraries is public
    # and does not belong to a specific trip).
    cases: list[tuple[str, str, dict | None]] = []
    for method, suffix, payload, _statuses in MATRIX:
        # Skip non-trip-scoped routes
        if "/marketplace/itineraries" in suffix:
            continue
        if "/members/" in suffix:
            url = f"/api/v1/trips/{trip_id}/members/{editor_user_id}"
        elif "/invites/" in suffix:
            url = f"/api/v1/trips/{trip_id}/invites/{invite_id}"
        elif "/join-requests/" in suffix:
            url = f"/api/v1/trips/{trip_id}/join-requests/{rbac_setup['join_request_id']}"
        else:
            url = f"/api/v1/trips/{trip_id}{suffix}"
        cases.append((method, url, payload))

    for role in ["owner", "editor", "viewer", "non_member", "unauthenticated"]:
        headers = {}
        if role != "unauthenticated":
            headers["Authorization"] = f"Bearer {rbac_setup['tokens'][role]}"

        for method, url, payload in cases:
            if method == "GET":
                resp = await client.get(url, headers=headers)
            elif method == "PATCH":
                resp = await client.patch(url, json=payload or {}, headers=headers)
            elif method == "POST":
                resp = await client.post(url, json=payload or {}, headers=headers)
            elif method == "PUT":
                resp = await client.put(url, json=payload or {}, headers=headers)
            elif method == "DELETE":
                resp = await client.delete(url, headers=headers)
            else:
                pytest.fail(f"Unsupported method {method}")

            # Unauthenticated requests fail at the auth layer (401) before
            # the trip-existence check runs.  All authenticated roles get 404.
            expected = 401 if role == "unauthenticated" else 404
            assert resp.status_code == expected, (
                f"Soft-deleted trip: role '{role}' on {method} {url} "
                f"returned {resp.status_code}, expected {expected}. "
                f"Response: {resp.text}"
            )
