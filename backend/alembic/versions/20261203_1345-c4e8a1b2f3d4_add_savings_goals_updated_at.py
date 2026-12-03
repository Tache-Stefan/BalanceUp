"""add updated_at column to savings_goals

Revision ID: c4e8a1b2f3d4
Revises: b8d959086b6f
Create Date: 2026-12-03 13:45:00.000000

"""

from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c4e8a1b2f3d4"
down_revision: Union[str, Sequence[str], None] = "b8d959086b6f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add updated_at timestamp column to savings_goals table."""
    op.execute(
        "ALTER TABLE savings_goals "
        "ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()"
    )


def downgrade() -> None:
    """Remove updated_at timestamp column from savings_goals table."""
    op.execute("ALTER TABLE savings_goals DROP COLUMN IF EXISTS updated_at")
