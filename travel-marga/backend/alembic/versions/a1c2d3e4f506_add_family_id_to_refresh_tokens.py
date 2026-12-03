"""add family_id to refresh_tokens

Revision ID: a1c2d3e4f506
Revises: b703b2526e37
Create Date: 2026-10-24 22:30:00.000000

Adds ``family_id`` (String(36), indexed) so that refresh-token rotation can
group successive tokens into a revocable family.  Existing rows are backfilled
with their own id as the family anchor.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "a1c2d3e4f506"
down_revision: str | Sequence[str] | None = "b703b2526e37"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("refresh_tokens", schema=None) as batch_op:
        batch_op.add_column(sa.Column("family_id", sa.String(length=36), nullable=True))

    # Backfill existing rows: each token becomes its own family anchor.
    op.execute("UPDATE refresh_tokens SET family_id = id WHERE family_id IS NULL")

    # Now enforce NOT NULL + index.
    with op.batch_alter_table("refresh_tokens", schema=None) as batch_op:
        batch_op.alter_column("family_id", nullable=False, existing_type=sa.String(length=36))
        batch_op.create_index(
            batch_op.f("ix_refresh_tokens_family_id"), ["family_id"], unique=False
        )


def downgrade() -> None:
    with op.batch_alter_table("refresh_tokens", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_refresh_tokens_family_id"))
        batch_op.drop_column("family_id")
