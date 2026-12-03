"""merge branches for new features

Revision ID: caa1fbeb8c81
Revises: 001_extend_user_profile, d8e9f0b1c2d3, e9a0b1c2d3e4
Create Date: 2026-11-01 14:53:58.223211

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'caa1fbeb8c81'
down_revision: Union[str, Sequence[str], None] = ('001_extend_user_profile', 'd8e9f0b1c2d3', 'e9a0b1c2d3e4')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create comments, reactions, activity_votes, notifications,
    packing_items, budget_categories tables."""
    op.create_table(
        "comments",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("trip_id", sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("user_id", sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("target_type",
            sa.Enum("day", "activity", name="comment_target_type"), nullable=False),
        sa.Column("target_id", sa.String(length=36), nullable=False, index=True),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
            server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
            server_default=sa.text("now()")),
    )
    op.create_table(
        "reactions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("trip_id", sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("user_id", sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("target_type",
            sa.Enum("day", "activity", "comment", name="reaction_target_type"), nullable=False),
        sa.Column("target_id", sa.String(length=36), nullable=False, index=True),
        sa.Column("emoji", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
            server_default=sa.text("now()")),
        sa.UniqueConstraint("user_id", "target_type", "target_id", "emoji",
            name="uq_reactions_user_target_emoji"),
    )
    op.create_table(
        "activity_votes",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("trip_id", sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("activity_id", sa.String(length=36),
            sa.ForeignKey("activities.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("user_id", sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("value", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
            server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
            server_default=sa.text("now()")),
        sa.UniqueConstraint("activity_id", "user_id", name="uq_votes_activity_user"),
        sa.CheckConstraint("value IN (1, -1)", name="ck_vote_value"),
    )
    op.create_table(
        "notifications",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_id", sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("trip_id", sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"), nullable=True, index=True),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False, server_default=sa.text("'{}'::json")),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
            server_default=sa.text("now()")),
        sa.Index("ix_notifications_user_read_created",
                 "user_id", "is_read", sa.text("created_at DESC")),
    )
    op.create_table(
        "packing_items",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("trip_id", sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False, server_default="General"),
        sa.Column("quantity", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("assigned_to", sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("is_packed", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("packed_by", sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("packed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
            server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
            server_default=sa.text("now()")),
        sa.Index("ix_packing_items_trip_category", "trip_id", "category"),
    )
    op.create_table(
        "budget_categories",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("trip_id", sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("allocated_amount", sa.Numeric(12, 2), nullable=False, server_default="0"),
        sa.Column("color", sa.String(length=16), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
            server_default=sa.text("now()")),
    )


def downgrade() -> None:
    """Drop the new tables."""
    op.drop_index("ix_packing_items_trip_category", table_name="packing_items")
    op.drop_table("packing_items")
    op.drop_index("ix_notifications_user_read_created", table_name="notifications")
    op.drop_table("notifications")
    op.drop_table("activity_votes")
    op.drop_table("reactions")
    op.drop_table("comments")
    op.drop_table("budget_categories")
