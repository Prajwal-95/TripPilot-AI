"""Role-based permissions."""

from __future__ import annotations

from enum import Enum


class Capability(str, Enum):
    EDIT_TRIP = "edit_trip"
    DELETE_TRIP = "delete_trip"
    MANAGE_MEMBERS = "manage_members"
    EDIT_BUDGET = "edit_budget"
    PUBLISH_TEMPLATE = "publish_template"
    VIEW_AUDIT_LOG = "view_audit_log"
    ADD_EDIT_ACTIVITIES = "add_edit_activities"
    ADD_EXPENSES = "add_expenses"
    CREATE_POLLS = "create_polls"
    ADD_PACKING_ITEMS = "add_packing_items"
    VIEW_ITINERARY = "view_itinerary"
    CAST_VOTES = "cast_votes"
    ADD_COMMENTS = "add_comments"
    VIEW_SETTLEMENT = "view_settlement"


ROLE_CAPABILITIES = {
    "owner": {
        Capability.EDIT_TRIP,
        Capability.DELETE_TRIP,
        Capability.MANAGE_MEMBERS,
        Capability.EDIT_BUDGET,
        Capability.PUBLISH_TEMPLATE,
        Capability.VIEW_AUDIT_LOG,
        Capability.ADD_EDIT_ACTIVITIES,
        Capability.ADD_EXPENSES,
        Capability.CREATE_POLLS,
        Capability.ADD_PACKING_ITEMS,
        Capability.VIEW_ITINERARY,
        Capability.CAST_VOTES,
        Capability.ADD_COMMENTS,
        Capability.VIEW_SETTLEMENT,
    },
    "editor": {
        Capability.ADD_EDIT_ACTIVITIES,
        Capability.ADD_EXPENSES,
        Capability.CREATE_POLLS,
        Capability.ADD_PACKING_ITEMS,
        Capability.VIEW_ITINERARY,
        Capability.CAST_VOTES,
        Capability.ADD_COMMENTS,
        Capability.VIEW_SETTLEMENT,
    },
    "viewer": {
        Capability.VIEW_ITINERARY,
        Capability.CAST_VOTES,
        Capability.ADD_COMMENTS,
        Capability.VIEW_SETTLEMENT,
    },
}


def has_capability(role: str, capability: Capability) -> bool:
    caps = ROLE_CAPABILITIES.get(role, set())
    return capability in caps
