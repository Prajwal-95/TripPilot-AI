"""create emergency safety tables

Revision ID: f2a3b4c5d6e7
Revises: caa1fbeb8c81
Create Date: 2026-11-01 15:30:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f2a3b4c5d6e7"
down_revision: Union[str, Sequence[str], None] = "caa1fbeb8c81"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create emergency_directories and member_safety_profiles tables."""
    op.create_table(
        "emergency_directories",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "trip_id",
            sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("country_code", sa.String(length=2), nullable=False, server_default="US"),
        sa.Column("police_number", sa.String(length=32), nullable=False, server_default="911"),
        sa.Column("ambulance_number", sa.String(length=32), nullable=False, server_default="911"),
        sa.Column("fire_number", sa.String(length=32), nullable=False, server_default="911"),
        sa.Column("general_emergency", sa.String(length=32), nullable=True),
        sa.Column("nearest_hospital_name", sa.String(length=255), nullable=True),
        sa.Column("nearest_hospital_address", sa.Text(), nullable=True),
        sa.Column("nearest_hospital_phone", sa.String(length=32), nullable=True),
        sa.Column("embassy_info", sa.JSON(), nullable=True),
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
        sa.UniqueConstraint("trip_id", name="uq_emergency_directory_trip"),
    )
    op.create_table(
        "member_safety_profiles",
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
        sa.Column("blood_type", sa.String(length=8), nullable=True),
        sa.Column("allergies", sa.Text(), nullable=True),
        sa.Column("medications", sa.Text(), nullable=True),
        sa.Column("medical_conditions", sa.Text(), nullable=True),
        sa.Column(
            "emergency_contact_name",
            sa.String(length=255),
            nullable=False,
            server_default="",
        ),
        sa.Column(
            "emergency_contact_relationship",
            sa.String(length=128),
            nullable=False,
            server_default="",
        ),
        sa.Column(
            "emergency_contact_phone",
            sa.String(length=32),
            nullable=False,
            server_default="",
        ),
        sa.Column("insurance_provider", sa.String(length=128), nullable=True),
        sa.Column("insurance_policy_number", sa.String(length=64), nullable=True),
        sa.Column("insurance_contact_phone", sa.String(length=32), nullable=True),
        sa.Column("is_shared_with_group", sa.Boolean(), nullable=False, server_default="true"),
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
        sa.UniqueConstraint("trip_id", "user_id", name="uq_safety_profile_trip_user"),
    )


def downgrade() -> None:
    """Drop emergency_directories and member_safety_profiles tables."""
    op.drop_table("member_safety_profiles")
    op.drop_table("emergency_directories")