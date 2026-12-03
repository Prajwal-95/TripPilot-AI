"""create bookings, document_vault tables; add calendar_token to trip_members

Revision ID: 0a1b2c3d4e5f
Revises: f2a3b4c5d6e7
Create Date: 2026-11-02 10:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0a1b2c3d4e5f"
down_revision: Union[str, Sequence[str], None] = "f2a3b4c5d6e7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create bookings, document_vault tables; add calendar_token column."""
    op.create_table(
        "bookings",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "trip_id",
            sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "created_by",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "booking_type",
            sa.Enum("flight", "train", "lodging", "rental_cab", name="booking_type"),
            nullable=False,
        ),
        sa.Column("provider_name", sa.String(length=128), nullable=False),
        sa.Column("confirmation_code", sa.String(length=64), nullable=False, index=True),
        sa.Column(
            "status",
            sa.Enum("confirmed", "waitlisted", "cancelled", name="booking_status"),
            nullable=False,
            server_default="confirmed",
        ),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("start_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_time", sa.DateTime(timezone=True), nullable=True),
        sa.Column("location_start", sa.String(length=255), nullable=True),
        sa.Column("location_end", sa.String(length=255), nullable=True),
        sa.Column("details", sa.JSON(), nullable=True),
        sa.Column("cost", sa.Text(), nullable=True),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="INR"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Index("ix_bookings_trip_type", "trip_id", "booking_type"),
        sa.Index("ix_bookings_trip_start", "trip_id", "start_time"),
    )
    op.create_table(
        "document_vault",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "trip_id",
            sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "document_type",
            sa.Enum(
                "aadhaar",
                "passport",
                "visa",
                "driving_license",
                "travel_insurance",
                "ticket_pdf",
                "other",
                name="document_type",
            ),
            nullable=False,
            server_default="other",
        ),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("document_number_masked", sa.String(length=64), nullable=True),
        sa.Column("file_url", sa.String(length=512), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=True),
        sa.Column(
            "mime_type",
            sa.String(length=128),
            nullable=False,
            server_default="application/pdf",
        ),
        sa.Column(
            "is_shared_with_trip",
            sa.Boolean(),
            nullable=False,
            server_default="false",
        ),
        sa.Column("expires_at", sa.Date(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Index("ix_document_vault_trip_user", "trip_id", "user_id"),
    )
    op.add_column(
        "trip_members",
        sa.Column(
            "calendar_token",
            sa.String(length=64),
            nullable=True,
            unique=True,
            index=True,
        ),
    )


def downgrade() -> None:
    """Drop bookings, document_vault tables; remove calendar_token column."""
    op.drop_column("trip_members", "calendar_token")
    op.drop_table("document_vault")
    op.drop_table("bookings")