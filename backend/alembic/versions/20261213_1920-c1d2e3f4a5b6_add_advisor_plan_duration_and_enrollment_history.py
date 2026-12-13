"""add advisor plan duration and enrollment history

Revision ID: c1d2e3f4a5b6
Revises: b9d4f6a8c2e1
Create Date: 2026-12-13 19:20:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "c1d2e3f4a5b6"
down_revision: Union[str, Sequence[str], None] = "b9d4f6a8c2e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add plan duration fields on moderator_profiles and enrollment snapshot/period columns."""
    op.add_column(
        "moderator_profiles",
        sa.Column(
            "plan_duration_value",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("30"),
        ),
    )
    op.add_column(
        "moderator_profiles",
        sa.Column(
            "plan_duration_unit",
            sa.String(length=16),
            nullable=False,
            server_default=sa.text("'days'"),
        ),
    )
    op.create_check_constraint(
        "ck_moderator_profiles_plan_duration_value_positive",
        "moderator_profiles",
        "plan_duration_value > 0",
    )
    op.create_check_constraint(
        "ck_moderator_profiles_plan_duration_unit_valid",
        "moderator_profiles",
        "plan_duration_unit IN ('days', 'months')",
    )

    op.add_column(
        "consultation_requests",
        sa.Column("plan_title_snapshot", sa.String(length=160), nullable=True),
    )
    op.add_column(
        "consultation_requests",
        sa.Column(
            "plan_highlights_snapshot",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
        ),
    )
    op.add_column(
        "consultation_requests",
        sa.Column("plan_price_snapshot", sa.Numeric(precision=10, scale=2), nullable=True),
    )
    op.add_column(
        "consultation_requests",
        sa.Column("plan_currency_snapshot", sa.String(length=3), nullable=True),
    )
    op.add_column(
        "consultation_requests",
        sa.Column("plan_duration_value_snapshot", sa.SmallInteger(), nullable=True),
    )
    op.add_column(
        "consultation_requests",
        sa.Column("plan_duration_unit_snapshot", sa.String(length=16), nullable=True),
    )
    op.add_column(
        "consultation_requests",
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "consultation_requests",
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_check_constraint(
        "ck_consultation_requests_plan_duration_value_snapshot_positive",
        "consultation_requests",
        "plan_duration_value_snapshot IS NULL OR plan_duration_value_snapshot > 0",
    )
    op.create_check_constraint(
        "ck_consultation_requests_plan_duration_unit_snapshot_valid",
        "consultation_requests",
        "plan_duration_unit_snapshot IS NULL "
        "OR plan_duration_unit_snapshot IN ('days', 'months')",
    )


def downgrade() -> None:
    """Remove advisor plan duration and enrollment snapshot/period columns."""
    op.drop_constraint(
        "ck_consultation_requests_plan_duration_unit_snapshot_valid",
        "consultation_requests",
        type_="check",
    )
    op.drop_constraint(
        "ck_consultation_requests_plan_duration_value_snapshot_positive",
        "consultation_requests",
        type_="check",
    )
    op.drop_column("consultation_requests", "ends_at")
    op.drop_column("consultation_requests", "starts_at")
    op.drop_column("consultation_requests", "plan_duration_unit_snapshot")
    op.drop_column("consultation_requests", "plan_duration_value_snapshot")
    op.drop_column("consultation_requests", "plan_currency_snapshot")
    op.drop_column("consultation_requests", "plan_price_snapshot")
    op.drop_column("consultation_requests", "plan_highlights_snapshot")
    op.drop_column("consultation_requests", "plan_title_snapshot")

    op.drop_constraint(
        "ck_moderator_profiles_plan_duration_unit_valid",
        "moderator_profiles",
        type_="check",
    )
    op.drop_constraint(
        "ck_moderator_profiles_plan_duration_value_positive",
        "moderator_profiles",
        type_="check",
    )
    op.drop_column("moderator_profiles", "plan_duration_unit")
    op.drop_column("moderator_profiles", "plan_duration_value")
