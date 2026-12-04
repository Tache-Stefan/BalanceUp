from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.content import Article
from app.models.enums import ArticleStatus, BadgeCriteria, CategoryType, UserRole
from app.models.finance import Category
from app.models.gamification import Badge
from app.models.user import User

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

DEFAULT_USERS: tuple[tuple[str, str, str, UserRole], ...] = (
    (
        "admin@balanceup.app",
        "$2b$12$8pG4aSWNTOXUgRlrB5Fgi.cxRyx7NJzfo1M9bCywMPKFlZaannerC",
        "BalanceUp Admin",
        UserRole.ADMIN,
    ),
    (
        "moderator@balanceup.app",
        "$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC",
        "BalanceUp Moderator",
        UserRole.MODERATOR,
    ),
)

DEFAULT_ARTICLES: tuple[tuple[str, str, int, str], ...] = (
    (
        "Fixed vs. Variable Expenses: How to Prioritize Needs Over Wants",
        "Basics",
        4,
        (
            "## 1. The Difference That Saves You Money\n\n"
            "Fixed costs stay about the same each month—think rent, student dorms, and phone "
            "subscriptions. Variable costs, like eating out and impulse snacks, change with your "
            "choices. Cover your essentials first, then decide what's left for the extras.\n\n"
            "## 2. The Student 50/30/20 Rule\n\n"
            "Allocate 50% for needs, 30% for wants, and 20% directly into savings before planning "
            "weekend leisure.\n\n"
            "> Actionable Habit: Review your last 5 transactions in BalanceUp and tag which ones "
            "were true necessities."
        ),
    ),
    (
        "How to Build Your First 1,000 RON Emergency Buffer",
        "Saving",
        3,
        (
            "## 1. Start Smaller Than You Think\n\n"
            "Step-by-step method to save small amounts without feeling restricted. Even setting "
            "aside 25 to 50 RON each week builds momentum quickly.\n\n"
            "## 2. Automate Your Savings Goal\n\n"
            "Create a dedicated Emergency Buffer goal in BalanceUp and transfer your target "
            "amount right when your scholarship, allowance, or salary arrives.\n\n"
            "> Actionable Habit: Open your Savings Goals card today and set a 1,000 RON target "
            "with a realistic monthly contribution."
        ),
    ),
    (
        "The Zero-Based Budgeting Method Explained",
        "Budgeting",
        5,
        (
            "## 1. Give Every Single Leu a Job\n\n"
            "Zero-based budgeting means your monthly income minus your planned expenses and "
            "savings equals zero. Nothing is left unplanned or accidentally spent.\n\n"
            "## 2. Adjust Without Guilt\n\n"
            "If groceries cost a little more this week, simply shift funds from another flexible "
            "category. A budget is a living plan, not a punishment.\n\n"
            "> Actionable Habit: Set monthly category limits for your top 3 spending categories "
            "so BalanceUp alerts you proactively at 80%."
        ),
    ),
    (
        "Smart Grocery Shopping on a Tight Schedule",
        "Student Life",
        3,
        (
            "## 1. Plan Three Core Meals\n\n"
            "Meal planning and bulk buying strategies that cut dining-out costs in half. Pick "
            "three versatile meals you actually enjoy cooking during busy exam weeks.\n\n"
            "## 2. Shop With a List, Never Hungry\n\n"
            "Checking your pantry before heading to the store prevents duplicate purchases and "
            "food waste while keeping your Groceries budget comfortably green.\n\n"
            "> Actionable Habit: Write a 10-item grocery list on Sunday and compare your weekly "
            "food delivery spending before and after."
        ),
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


def seed_default_users(db: Session) -> int:
    """Insert default local test admin and moderator accounts idempotently."""
    rows = [
        {
            "email": email,
            "password_hash": password_hash,
            "display_name": display_name,
            "role": role,
            "is_active": True,
        }
        for email, password_hash, display_name, role in DEFAULT_USERS
    ]
    stmt = (
        pg_insert(User)
        .values(rows)
        .on_conflict_do_nothing(index_elements=[func.lower(User.email)])
        .returning(User.id)
    )
    inserted_ids = db.scalars(stmt).all()
    db.flush()
    return len(inserted_ids)


def seed_default_articles(db: Session) -> int:
    """Insert starter educational articles idempotently using the default moderator account."""
    moderator = db.scalar(select(User).where(func.lower(User.email) == "moderator@balanceup.app"))
    if moderator is None:
        return 0

    existing_titles = set(db.scalars(select(func.lower(Article.title))).all())
    now = datetime.now(UTC)
    inserted = 0

    for title, topic, reading_time_minutes, content in DEFAULT_ARTICLES:
        if title.lower() in existing_titles:
            continue
        db.add(
            Article(
                author_id=moderator.id,
                title=title,
                topic=topic,
                reading_time_minutes=reading_time_minutes,
                content=content,
                status=ArticleStatus.PUBLISHED,
                published_at=now,
            )
        )
        inserted += 1

    db.flush()
    return inserted


def main() -> None:
    """Seed default categories, badges, test accounts, and starter articles."""
    with SessionLocal() as db:
        inserted_categories = seed_default_categories(db)
        inserted_badges = seed_default_badges(db)
        inserted_users = seed_default_users(db)
        inserted_articles = seed_default_articles(db)
        db.commit()
    print(
        f"Seeded {inserted_categories} default global categories, "
        f"{inserted_badges} default badges, {inserted_users} default users, "
        f"and {inserted_articles} default articles."
    )


if __name__ == "__main__":
    main()
