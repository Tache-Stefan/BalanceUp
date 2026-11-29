"""seed default categories

Revision ID: b8d959086b6f
Revises: 214f0d2627c9
Create Date: 2026-11-29 10:33:43.584890

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql as pg

# revision identifiers, used by Alembic.
revision: str = "b8d959086b6f"
down_revision: Union[str, Sequence[str], None] = "214f0d2627c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SEED_CATEGORIES: tuple[tuple[str, str], ...] = (
    # Income
    ("Salary", "income"),
    ("Scholarship", "income"),
    ("Allowance", "income"),
    ("Freelance", "income"),
    ("Gifts", "income"),
    ("Other Income", "income"),
    # Expense
    ("Groceries", "expense"),
    ("Food Delivery & Dining", "expense"),
    ("Housing & Rent", "expense"),
    ("Utilities", "expense"),
    ("Transportation", "expense"),
    ("Subscriptions", "expense"),
    ("Entertainment", "expense"),
    ("Health", "expense"),
    ("Education", "expense"),
    ("Shopping", "expense"),
    ("Other Expense", "expense"),
)

categories_table = sa.table(
    "categories",
    sa.column("user_id", sa.BigInteger),
    sa.column("name", sa.String),
    sa.column("type", pg.ENUM("income", "expense", name="category_type", create_type=False)),
    sa.column("is_active", sa.Boolean),
)


def upgrade() -> None:
    """Seed default global income and expense categories."""
    rows = [
        {"user_id": None, "name": name, "type": category_type, "is_active": True}
        for name, category_type in SEED_CATEGORIES
    ]
    stmt = (
        pg.insert(categories_table)
        .values(rows)
        .on_conflict_do_nothing(
            index_elements=[sa.func.lower(categories_table.c.name), categories_table.c.type],
            index_where=categories_table.c.user_id.is_(None),
        )
    )
    op.execute(stmt)


def downgrade() -> None:
    """Remove seeded default global categories."""
    pairs = [(name.lower(), category_type) for name, category_type in SEED_CATEGORIES]
    stmt = sa.delete(categories_table).where(
        categories_table.c.user_id.is_(None),
        sa.tuple_(
            sa.func.lower(categories_table.c.name),
            sa.cast(categories_table.c.type, sa.String),
        ).in_(pairs),
    )
    op.execute(stmt)
