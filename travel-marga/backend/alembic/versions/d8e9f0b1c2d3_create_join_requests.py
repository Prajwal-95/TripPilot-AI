"""create_join_requests

Revision ID: d8e9f0b1c2d3
Revises: c7d8e9f0a1b2
Create Date: 2026-10-31 14:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd8e9f0b1c2d3'
down_revision: Union[str, Sequence[str], None] = 'c7d8e9f0a1b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create join_requests table."""
    op.create_table(
        'join_requests',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('trip_id', sa.String(length=36), nullable=False),
        sa.Column('user_id', sa.String(length=36), nullable=False),
        sa.Column('invite_id', sa.String(length=36), nullable=False),
        sa.Column(
            'status',
            sa.Enum('pending', 'approved', 'rejected', 'cancelled', name='joinrequeststatus'),
            nullable=False,
        ),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['invite_id'], ['invites.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['trip_id'], ['trips.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('trip_id', 'user_id', name='uq_join_requests_trip_user'),
    )
    op.create_index('ix_join_requests_trip_id', 'join_requests', ['trip_id'])
    op.create_index('ix_join_requests_user_id', 'join_requests', ['user_id'])
    op.create_index('ix_join_requests_invite_id', 'join_requests', ['invite_id'])


def downgrade() -> None:
    """Drop join_requests table."""
    op.drop_index('ix_join_requests_invite_id', table_name='join_requests')
    op.drop_index('ix_join_requests_user_id', table_name='join_requests')
    op.drop_index('ix_join_requests_trip_id', table_name='join_requests')
    op.drop_table('join_requests')