"""seed default users

Revision ID: e6a1c3d4f5b6
Revises: d5f9b2c3e4a5
Create Date: 2026-12-04 14:00:00.000000

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql as pg

# revision identifiers, used by Alembic.
revision: str = "e6a1c3d4f5b6"
down_revision: Union[str, Sequence[str], None] = "d5f9b2c3e4a5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SEED_USERS: tuple[tuple[str, str, str, str], ...] = (
    (
        "admin@balanceup.app",
        "$2b$12$8pG4aSWNTOXUgRlrB5Fgi.cxRyx7NJzfo1M9bCywMPKFlZaannerC",
        "BalanceUp Admin",
        "admin",
    ),
    (
        "mihai.radulescu@balanceup.app",
        "$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC",
        "Mihai Radulescu",
        "moderator",
    ),
)

users_table = sa.table(
    "users",
    sa.column("email", sa.String),
    sa.column("password_hash", sa.String),
    sa.column("display_name", sa.String),
    sa.column(
        "role",
        pg.ENUM(
            "user",
            "moderator",
            "admin",
            name="user_role",
            create_type=False,
        ),
    ),
    sa.column("is_active", sa.Boolean),
)


def upgrade() -> None:
    """Seed default local testing admin and moderator accounts."""
    rows = [
        {
            "email": email,
            "password_hash": password_hash,
            "display_name": display_name,
            "role": role,
            "is_active": True,
        }
        for email, password_hash, display_name, role in SEED_USERS
    ]
    stmt = (
        pg.insert(users_table)
        .values(rows)
        .on_conflict_do_nothing(index_elements=[sa.func.lower(users_table.c.email)])
    )
    op.execute(stmt)


def downgrade() -> None:
    """Remove seeded default local testing accounts."""
    emails = [email for email, *_ in SEED_USERS]
    stmt = sa.delete(users_table).where(sa.func.lower(users_table.c.email).in_(emails))
    op.execute(stmt)
