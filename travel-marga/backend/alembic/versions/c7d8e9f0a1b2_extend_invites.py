"""extend_invites

Revision ID: c7d8e9f0a1b2
Revises: 8af21665d638
Create Date: 2026-10-31 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c7d8e9f0a1b2'
down_revision: Union[str, Sequence[str], None] = '8af21665d638'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Extend invites with max_uses, current_uses, is_active; make expires_at nullable."""
    # expires_at becomes nullable (was NOT NULL before)
    op.alter_column('invites', 'expires_at', nullable=True)
    # Add new columns
    op.add_column(
        'invites',
        sa.Column('max_uses', sa.Integer(), nullable=True),
    )
    op.add_column(
        'invites',
        sa.Column('current_uses', sa.Integer(), nullable=False, server_default='0'),
    )
    op.add_column(
        'invites',
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='true'),
    )


def downgrade() -> None:
    """Revert invites extension."""
    op.drop_column('invites', 'is_active')
    op.drop_column('invites', 'current_uses')
    op.drop_column('invites', 'max_uses')
    op.alter_column('invites', 'expires_at', nullable=False)