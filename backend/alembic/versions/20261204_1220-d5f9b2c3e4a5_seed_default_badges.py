"""seed default badges

Revision ID: d5f9b2c3e4a5
Revises: c4e8a1b2f3d4
Create Date: 2026-12-04 12:20:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql as pg

# revision identifiers, used by Alembic.
revision: str = "d5f9b2c3e4a5"
down_revision: Union[str, Sequence[str], None] = "c4e8a1b2f3d4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SEED_BADGES: tuple[tuple[str, str, str, str, int], ...] = (
    (
        "Novice Saver",
        "Unlocked by reaching the 100 Points milestone through completed challenges "
        "and healthy budgeting.",
        "piggy-bank",
        "points",
        100,
    ),
    (
        "Budget Master",
        "Unlocked by reaching the 300 Points Silver Saver milestone through consistent budgeting.",
        "award",
        "points",
        300,
    ),
    (
        "Financial Guru",
        "Unlocked by reaching the 600 Points Gold milestone through sustained financial discipline.",
        "trophy",
        "points",
        600,
    ),
    (
        "7-Day Streak",
        "Maintain an active financial tracking streak for 7 consecutive days.",
        "flame",
        "streak_days",
        7,
    ),
    (
        "30-Day Streak",
        "Maintain an active financial tracking streak for 30 consecutive days.",
        "fire",
        "streak_days",
        30,
    ),
    (
        "First Quest Complete",
        "Complete your first spending challenge.",
        "check-circle",
        "challenges_completed",
        1,
    ),
    (
        "Challenge Champion",
        "Complete 5 spending challenges to build lasting money habits.",
        "medal",
        "challenges_completed",
        5,
    ),
)

badges_table = sa.table(
    "badges",
    sa.column("name", sa.String),
    sa.column("description", sa.Text),
    sa.column("icon", sa.String),
    sa.column(
        "criteria_type",
        pg.ENUM(
            "points",
            "streak_days",
            "challenges_completed",
            name="badge_criteria",
            create_type=False,
        ),
    ),
    sa.column("criteria_value", sa.Integer),
    sa.column("is_active", sa.Boolean),
)


def upgrade() -> None:
    """Seed default gamification badges."""
    rows = [
        {
            "name": name,
            "description": description,
            "icon": icon,
            "criteria_type": criteria_type,
            "criteria_value": criteria_value,
            "is_active": True,
        }
        for name, description, icon, criteria_type, criteria_value in SEED_BADGES
    ]
    stmt = pg.insert(badges_table).values(rows).on_conflict_do_nothing(index_elements=["name"])
    op.execute(stmt)


def downgrade() -> None:
    """Remove seeded default gamification badges."""
    names = [name for name, *_ in SEED_BADGES]
    stmt = sa.delete(badges_table).where(badges_table.c.name.in_(names))
    op.execute(stmt)
