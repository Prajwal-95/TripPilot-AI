"""extend_user_profile

Revision ID: 001_extend_user_profile
Revises: c7d8e9f0a1b2
Create Date: 2026-11-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '001_extend_user_profile'
down_revision: Union[str, Sequence[str], None] = 'c7d8e9f0a1b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add display_name, avatar_url, bio, preferred_currency, timezone to users."""
    # display_name already exists in initial schema; ensure it has a default
    op.alter_column('users', 'display_name', server_default='')
    op.add_column('users', sa.Column('avatar_url', sa.String(500), nullable=True))
    op.add_column('users', sa.Column('bio', sa.String(2000), nullable=True))
    op.add_column('users', sa.Column('preferred_currency', sa.String(3), nullable=False, server_default='USD'))
    op.add_column('users', sa.Column('timezone', sa.String(50), nullable=False, server_default='UTC'))


def downgrade() -> None:
    """Remove profile extension columns."""
    op.drop_column('users', 'timezone')
    op.drop_column('users', 'preferred_currency')
    op.drop_column('users', 'bio')
    op.drop_column('users', 'avatar_url')
    op.alter_column('users', 'display_name', server_default=None)