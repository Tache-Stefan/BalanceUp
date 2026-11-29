from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.enums import CategoryType
from app.models.finance import Category

DEFAULT_GLOBAL_CATEGORIES: tuple[tuple[str, CategoryType], ...] = (
    # Income
    ("Salary", CategoryType.INCOME),
    ("Scholarship", CategoryType.INCOME),
    ("Allowance", CategoryType.INCOME),
    ("Freelance", CategoryType.INCOME),
    ("Gifts", CategoryType.INCOME),
    ("Other Income", CategoryType.INCOME),
    # Expense
    ("Groceries", CategoryType.EXPENSE),
    ("Food Delivery & Dining", CategoryType.EXPENSE),
    ("Housing & Rent", CategoryType.EXPENSE),
    ("Utilities", CategoryType.EXPENSE),
    ("Transportation", CategoryType.EXPENSE),
    ("Subscriptions", CategoryType.EXPENSE),
    ("Entertainment", CategoryType.EXPENSE),
    ("Health", CategoryType.EXPENSE),
    ("Education", CategoryType.EXPENSE),
    ("Shopping", CategoryType.EXPENSE),
    ("Other Expense", CategoryType.EXPENSE),
)


def seed_default_categories(db: Session) -> int:
    """Insert default global categories idempotently and return the count added."""
    rows = [
        {"user_id": None, "name": name, "type": category_type, "is_active": True}
        for name, category_type in DEFAULT_GLOBAL_CATEGORIES
    ]
    stmt = (
        pg_insert(Category)
        .values(rows)
        .on_conflict_do_nothing(
            index_elements=[func.lower(Category.name), Category.type],
            index_where=Category.user_id.is_(None),
        )
        .returning(Category.id)
    )
    inserted_ids = db.scalars(stmt).all()
    db.flush()
    return len(inserted_ids)


def main() -> None:
    """Seed default global categories into the configured database."""
    with SessionLocal() as db:
        inserted = seed_default_categories(db)
        db.commit()
    print(f"Seeded {inserted} default global categories.")


if __name__ == "__main__":
    main()
