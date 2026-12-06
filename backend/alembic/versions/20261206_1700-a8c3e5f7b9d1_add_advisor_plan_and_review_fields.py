"""add advisor plan and review fields

Revision ID: a8c3e5f7b9d1
Revises: f7b2d4e5a6c7
Create Date: 2026-12-06 17:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "a8c3e5f7b9d1"
down_revision: Union[str, Sequence[str], None] = "f7b2d4e5a6c7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add advisor saving plan fields and consultation review/reply columns."""
    op.add_column("moderator_profiles", sa.Column("headline", sa.String(length=160), nullable=True))
    op.add_column("moderator_profiles", sa.Column("education", sa.Text(), nullable=True))
    op.add_column("moderator_profiles", sa.Column("methodology", sa.Text(), nullable=True))
    op.add_column(
        "moderator_profiles",
        sa.Column(
            "plan_title",
            sa.String(length=160),
            nullable=False,
            server_default=sa.text("'Personalized Saving Plan'"),
        ),
    )
    op.add_column(
        "moderator_profiles",
        sa.Column(
            "plan_highlights",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )
    op.add_column(
        "moderator_profiles",
        sa.Column(
            "is_listed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )

    op.add_column(
        "consultation_requests",
        sa.Column("review_rating", sa.Numeric(precision=2, scale=1), nullable=True),
    )
    op.add_column(
        "consultation_requests",
        sa.Column("review_comment", sa.Text(), nullable=True),
    )
    op.add_column(
        "consultation_requests",
        sa.Column("review_created_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "consultation_requests",
        sa.Column("advisor_reply", sa.Text(), nullable=True),
    )
    op.add_column(
        "consultation_requests",
        sa.Column("advisor_replied_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_check_constraint(
        "ck_consultation_requests_review_rating_range",
        "consultation_requests",
        "review_rating IS NULL OR (review_rating >= 1.0 AND review_rating <= 5.0)",
    )


def downgrade() -> None:
    """Remove advisor saving plan fields and consultation review/reply columns."""
    op.drop_constraint(
        "ck_consultation_requests_review_rating_range",
        "consultation_requests",
        type_="check",
    )
    op.drop_column("consultation_requests", "advisor_replied_at")
    op.drop_column("consultation_requests", "advisor_reply")
    op.drop_column("consultation_requests", "review_created_at")
    op.drop_column("consultation_requests", "review_comment")
    op.drop_column("consultation_requests", "review_rating")

    op.drop_column("moderator_profiles", "is_listed")
    op.drop_column("moderator_profiles", "plan_highlights")
    op.drop_column("moderator_profiles", "plan_title")
    op.drop_column("moderator_profiles", "methodology")
    op.drop_column("moderator_profiles", "education")
    op.drop_column("moderator_profiles", "headline")
