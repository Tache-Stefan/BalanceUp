"""add article topic and reading time

Revision ID: f7b2d4e5a6c7
Revises: e6a1c3d4f5b6
Create Date: 2026-12-04 15:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "f7b2d4e5a6c7"
down_revision: Union[str, Sequence[str], None] = "e6a1c3d4f5b6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add topic and reading_time_minutes columns to articles."""
    op.add_column(
        "articles",
        sa.Column(
            "topic",
            sa.String(length=50),
            nullable=False,
            server_default=sa.text("'Basics'"),
        ),
    )
    op.add_column(
        "articles",
        sa.Column(
            "reading_time_minutes",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("3"),
        ),
    )
    op.create_check_constraint(
        "ck_articles_reading_time_positive",
        "articles",
        "reading_time_minutes > 0",
    )


def downgrade() -> None:
    """Remove topic and reading_time_minutes columns from articles."""
    op.drop_constraint("ck_articles_reading_time_positive", "articles", type_="check")
    op.drop_column("articles", "reading_time_minutes")
    op.drop_column("articles", "topic")
