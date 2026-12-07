"""add budget alert threshold pct

Revision ID: b9d4f6a8c2e1
Revises: a8c3e5f7b9d1
Create Date: 2026-12-06 21:10:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "b9d4f6a8c2e1"
down_revision: Union[str, Sequence[str], None] = "a8c3e5f7b9d1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add configurable alert_threshold_pct column to monthly_budgets."""
    op.add_column(
        "monthly_budgets",
        sa.Column(
            "alert_threshold_pct",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("80"),
        ),
    )
    op.create_check_constraint(
        "ck_monthly_budgets_alert_threshold_pct_range",
        "monthly_budgets",
        "alert_threshold_pct >= 10 AND alert_threshold_pct <= 100 AND alert_threshold_pct % 10 = 0",
    )


def downgrade() -> None:
    """Remove alert_threshold_pct column from monthly_budgets."""
    op.drop_constraint(
        "ck_monthly_budgets_alert_threshold_pct_range",
        "monthly_budgets",
        type_="check",
    )
    op.drop_column("monthly_budgets", "alert_threshold_pct")
