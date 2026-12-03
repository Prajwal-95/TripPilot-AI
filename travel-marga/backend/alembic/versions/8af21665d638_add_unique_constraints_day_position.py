"""add_unique_constraints_day_position

Revision ID: 8af21665d638
Revises: a1c2d3e4f506
Create Date: 2026-10-27 12:14:43.960254

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '8af21665d638'
down_revision: Union[str, Sequence[str], None] = 'a1c2d3e4f506'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Unique constraint: one day per index per itinerary version (deferred for reorder)
    op.execute(
        """
        ALTER TABLE days
        ADD CONSTRAINT uq_days_itinerary_version_day_index
        UNIQUE (itinerary_version_id, day_index)
        DEFERRABLE INITIALLY DEFERRED
        """
    )
    # Unique constraint: one activity per position per day (deferred for gap rewrite)
    op.execute(
        """
        ALTER TABLE activities
        ADD CONSTRAINT uq_activities_day_id_position
        UNIQUE (day_id, position)
        DEFERRABLE INITIALLY DEFERRED
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint("uq_activities_day_id_position", "activities", type_="unique")
    op.drop_constraint("uq_days_itinerary_version_day_index", "days", type_="unique")
