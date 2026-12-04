from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.enums import BadgeCriteria, CategoryType
from app.models.finance import Category
from app.models.gamification import Badge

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

DEFAULT_BADGES: tuple[tuple[str, str, str, BadgeCriteria, int], ...] = (
    (
        "Novice Saver",
        "Unlocked by reaching the 100 Points milestone through completed challenges "
        "and healthy budgeting.",
        "piggy-bank",
        BadgeCriteria.POINTS,
        100,
    ),
    (
        "Budget Master",
        "Unlocked by reaching the 300 Points Silver Saver milestone through consistent budgeting.",
        "award",
        BadgeCriteria.POINTS,
        300,
    ),
    (
        "Financial Guru",
        "Unlocked by reaching the 600 Points Gold milestone through sustained "
        "financial discipline.",
        "trophy",
        BadgeCriteria.POINTS,
        600,
    ),
    (
        "7-Day Streak",
        "Maintain an active financial tracking streak for 7 consecutive days.",
        "flame",
        BadgeCriteria.STREAK_DAYS,
        7,
    ),
    (
        "30-Day Streak",
        "Maintain an active financial tracking streak for 30 consecutive days.",
        "fire",
        BadgeCriteria.STREAK_DAYS,
        30,
    ),
    (
        "First Quest Complete",
        "Complete your first spending challenge.",
        "check-circle",
        BadgeCriteria.CHALLENGES_COMPLETED,
        1,
    ),
    (
        "Challenge Champion",
        "Complete 5 spending challenges to build lasting money habits.",
        "medal",
        BadgeCriteria.CHALLENGES_COMPLETED,
        5,
    ),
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


def seed_default_badges(db: Session) -> int:
    """Insert default gamification badges idempotently and return the count added."""
    rows = [
        {
            "name": name,
            "description": description,
            "icon": icon,
            "criteria_type": criteria_type,
            "criteria_value": criteria_value,
            "is_active": True,
        }
        for name, description, icon, criteria_type, criteria_value in DEFAULT_BADGES
    ]
    stmt = (
        pg_insert(Badge)
        .values(rows)
        .on_conflict_do_nothing(index_elements=[Badge.name])
        .returning(Badge.id)
    )
    inserted_ids = db.scalars(stmt).all()
    db.flush()
    return len(inserted_ids)


def main() -> None:
    """Seed default global categories and badges into the configured database."""
    with SessionLocal() as db:
        inserted_categories = seed_default_categories(db)
        inserted_badges = seed_default_badges(db)
        db.commit()
    print(
        f"Seeded {inserted_categories} default global categories "
        f"and {inserted_badges} default badges."
    )


if __name__ == "__main__":
    main()
