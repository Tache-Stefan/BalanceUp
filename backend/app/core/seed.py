from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.consultation import ConsultationRequest, Payment
from app.models.content import Article
from app.models.enums import (
    ArticleStatus,
    BadgeCriteria,
    CategoryType,
    ChallengeStatus,
    ConsultationStatus,
    PaymentStatus,
    UserRole,
    VerificationStatus,
)
from app.models.finance import Category
from app.models.gamification import Badge, Challenge, UserChallenge
from app.models.user import ModeratorProfile, User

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
        "mihai.radulescu@balanceup.app",
        "$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC",
        "Mihai Radulescu",
        UserRole.MODERATOR,
    ),
    (
        "elena.dumitru@balanceup.app",
        "$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC",
        "Elena Dumitru",
        UserRole.MODERATOR,
    ),
    (
        "radu.ionescu@balanceup.app",
        "$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC",
        "Radu Ionescu",
        UserRole.MODERATOR,
    ),
    (
        "andrei.m@balanceup.app",
        "$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC",
        "Andrei M.",
        UserRole.USER,
    ),
    (
        "ioana.t@balanceup.app",
        "$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC",
        "Ioana T.",
        UserRole.USER,
    ),
    (
        "simona.v@balanceup.app",
        "$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC",
        "Simona V.",
        UserRole.USER,
    ),
)

DEFAULT_ADVISOR_PROFILES: tuple[dict[str, object], ...] = (
    {
        "email": "mihai.radulescu@balanceup.app",
        "headline": "Certified Financial Planner & Budgeting Coach",
        "specialization": "Student Budgeting & Cost Cutting",
        "experience_years": 4,
        "bio": (
            "Specialized in guiding university students through their first years of financial "
            "independence. I focus on eliminating stress around variable spending, optimizing "
            "fixed bills, and designing realistic, low-friction savings routines that stick."
        ),
        "education": "B.Sc. in Finance & Banking (ASE Bucharest), M.Sc. in Behavioral Economics.",
        "accreditation_details": (
            "Certified Financial Planner (CFP), European Financial Advisor (EFA)."
        ),
        "methodology": (
            "Advanced cash flow modeling with Excel/Python, zero-based budgeting systems, "
            "and habit-tracking frameworks tailored to student life."
        ),
        "plan_title": "3-Month Student Starter Plan",
        "plan_duration_value": 3,
        "plan_duration_unit": "months",
        "plan_highlights": [
            "Personalized monthly budget architecture based on your income profile",
            "Weekly check-in checklist to keep impulse spending under control",
            "Complete action plan with habit trackers and milestone goals",
        ],
        "consultation_price": Decimal("99.00"),
        "consultation_duration_min": 45,
        "availability_notes": "Mon-Fri 16:00-20:00 EET",
        "is_listed": True,
    },
    {
        "email": "elena.dumitru@balanceup.app",
        "headline": "Emergency Fund Strategist & Personal Finance Mentor",
        "specialization": "Emergency Fund & Saving Discipline",
        "experience_years": 6,
        "bio": (
            "Helping young professionals and students move from paycheck-to-paycheck stress to a "
            "calm, automated emergency fund without giving up the experiences they care about."
        ),
        "education": "B.Sc. in Economics (Babes-Bolyai University), Certified Money Coach.",
        "accreditation_details": (
            "Accredited Financial Counselor (AFC), Behavioral Savings Specialist."
        ),
        "methodology": (
            "Pay-yourself-first automation, envelope spending buckets, and step-by-step "
            "micro-saving challenges built around irregular student income."
        ),
        "plan_title": "Fast Emergency Buffer Roadmap",
        "plan_duration_value": 30,
        "plan_duration_unit": "days",
        "plan_highlights": [
            "Custom 1,000-2,500 RON emergency buffer timeline tailored to your cash flow",
            "Subscription and recurring-expense audit to free up monthly savings",
            "Automated savings split blueprint and milestone review session",
        ],
        "consultation_price": Decimal("120.00"),
        "consultation_duration_min": 50,
        "availability_notes": "Tue-Thu 14:00-19:00 EET",
        "is_listed": True,
    },
    {
        "email": "radu.ionescu@balanceup.app",
        "headline": "Fixed-Cost Optimizer & Debt-Free Graduation Coach",
        "specialization": "Debt Elimination & Fixed Costs",
        "experience_years": 5,
        "bio": (
            "Focused on helping students restructure rent, utilities, and credit installments so "
            "they graduate debt-free with clear monthly visibility and predictable savings."
        ),
        "education": "M.Sc. in Financial Management (ASE Bucharest).",
        "accreditation_details": (
            "European Financial Planner (EFP), Debt & Cash Flow Advisory Certificate."
        ),
        "methodology": (
            "Fixed-cost ratio diagnostics, debt-avalanche scheduling, and quarterly budget "
            "rebalancing templates."
        ),
        "plan_title": "Zero-Debt Graduation Strategy",
        "plan_duration_value": 6,
        "plan_duration_unit": "months",
        "plan_highlights": [
            "Complete audit of fixed costs, rent ratio, and recurring obligations",
            "Structured debt payoff calendar with zero-surprise monthly buffers",
            "1-on-1 Q&A follow-up to adjust your plan after the first month",
        ],
        "consultation_price": Decimal("140.00"),
        "consultation_duration_min": 60,
        "availability_notes": "Mon, Wed, Fri 17:00-21:00 EET",
        "is_listed": True,
    },
)

DEFAULT_ADVISOR_REVIEWS: tuple[dict[str, object], ...] = (
    {
        "student_email": "andrei.m@balanceup.app",
        "advisor_email": "mihai.radulescu@balanceup.app",
        "message": "Looking to organize my student rent and reduce weekend delivery spending.",
        "status": ConsultationStatus.COMPLETED,
        "rating": Decimal("5.0"),
        "comment": (
            "The 3-Month Starter Plan helped me organize my rent and stop overspending on "
            "delivery. Super practical!"
        ),
    },
    {
        "student_email": "simona.v@balanceup.app",
        "advisor_email": "mihai.radulescu@balanceup.app",
        "message": "Want a realistic savings routine on a part-time student budget.",
        "status": ConsultationStatus.COMPLETED,
        "rating": Decimal("4.8"),
        "comment": "Practical and realistic. Built my first 500 RON emergency fund in 2 months.",
    },
    {
        "student_email": "ioana.t@balanceup.app",
        "advisor_email": "elena.dumitru@balanceup.app",
        "message": "Need help building my first emergency buffer before exams.",
        "status": ConsultationStatus.COMPLETED,
        "rating": Decimal("4.9"),
        "comment": "Clear, actionable advice. Worth every leu.",
    },
    {
        "student_email": "andrei.m@balanceup.app",
        "advisor_email": "radu.ionescu@balanceup.app",
        "message": "Auditing my fixed monthly expenses and credit installments.",
        "status": ConsultationStatus.COMPLETED,
        "rating": Decimal("5.0"),
        "comment": (
            "Helped me cut 220 RON/month from fixed subscriptions and map out a clear payoff plan."
        ),
    },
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
    moderator = db.scalar(
        select(User).where(func.lower(User.email) == "mihai.radulescu@balanceup.app")
    )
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


def seed_default_advisors(db: Session) -> int:
    """Insert default verified advisor profiles and starter student reviews idempotently."""
    admin = db.scalar(select(User).where(func.lower(User.email) == "admin@balanceup.app"))
    if admin is None:
        return 0

    now = datetime.now(UTC)
    inserted_profiles = 0

    for item in DEFAULT_ADVISOR_PROFILES:
        email = str(item["email"]).lower()
        advisor_user = db.scalar(select(User).where(func.lower(User.email) == email))
        if advisor_user is None:
            continue

        existing_profile = db.get(ModeratorProfile, advisor_user.id)
        if existing_profile is None:
            db.add(
                ModeratorProfile(
                    user_id=advisor_user.id,
                    headline=str(item["headline"]),
                    specialization=str(item["specialization"]),
                    experience_years=int(item["experience_years"]),
                    bio=str(item["bio"]),
                    education=str(item["education"]),
                    accreditation_details=str(item["accreditation_details"]),
                    methodology=str(item["methodology"]),
                    plan_title=str(item["plan_title"]),
                    plan_duration_value=int(item["plan_duration_value"]),
                    plan_duration_unit=str(item["plan_duration_unit"]),
                    plan_highlights=list(item["plan_highlights"]),
                    consultation_price=item["consultation_price"],
                    consultation_duration_min=int(item["consultation_duration_min"]),
                    availability_notes=str(item["availability_notes"]),
                    is_listed=bool(item["is_listed"]),
                    verification_status=VerificationStatus.APPROVED,
                    verified_by=admin.id,
                    verified_at=now,
                )
            )
            inserted_profiles += 1

    db.flush()

    for review in DEFAULT_ADVISOR_REVIEWS:
        student = db.scalar(
            select(User).where(func.lower(User.email) == str(review["student_email"]).lower())
        )
        advisor = db.scalar(
            select(User).where(func.lower(User.email) == str(review["advisor_email"]).lower())
        )
        if student is None or advisor is None:
            continue

        existing_request = db.scalar(
            select(ConsultationRequest).where(
                ConsultationRequest.user_id == student.id,
                ConsultationRequest.moderator_id == advisor.id,
            )
        )
        if existing_request is not None:
            continue

        profile = db.get(ModeratorProfile, advisor.id)
        price = (
            profile.consultation_price
            if profile and profile.consultation_price
            else Decimal("99.00")
        )
        plan_title_snapshot = profile.plan_title if profile else "Personalized Saving Plan"
        plan_highlights_snapshot = list(profile.plan_highlights) if profile else []
        plan_duration_value = profile.plan_duration_value if profile else 30
        plan_duration_unit = profile.plan_duration_unit if profile else "days"
        seed_starts_at = now - timedelta(days=90)
        seed_ends_at = (
            now - timedelta(days=1) if review["status"] == ConsultationStatus.COMPLETED else None
        )
        consultation = ConsultationRequest(
            user_id=student.id,
            moderator_id=advisor.id,
            message=str(review["message"]),
            status=review["status"],
            user_contact=student.email,
            moderator_contact=advisor.email,
            responded_at=seed_starts_at,
            completed_at=seed_ends_at if review["status"] == ConsultationStatus.COMPLETED else None,
            plan_title_snapshot=plan_title_snapshot,
            plan_highlights_snapshot=plan_highlights_snapshot,
            plan_price_snapshot=price,
            plan_currency_snapshot="RON",
            plan_duration_value_snapshot=plan_duration_value,
            plan_duration_unit_snapshot=plan_duration_unit,
            starts_at=seed_starts_at,
            ends_at=seed_ends_at,
            review_rating=review["rating"],
            review_comment=str(review["comment"]),
            review_created_at=now,
        )
        db.add(consultation)
        db.flush()
        db.add(
            Payment(
                consultation_request_id=consultation.id,
                provider="mock_stripe",
                provider_payment_id=f"mock_seed_{consultation.id}_{advisor.id}_{student.id}",
                amount=price,
                currency="RON",
                status=PaymentStatus.SUCCEEDED,
                paid_at=now,
            )
        )

    db.flush()
    return inserted_profiles


def seed_default_challenges(db: Session) -> int:
    """Insert starter periodic challenges for the default moderator idempotently."""
    moderator = db.scalar(
        select(User).where(func.lower(User.email) == "mihai.radulescu@balanceup.app")
    )
    if moderator is None:
        return 0

    existing_titles = set(db.scalars(select(func.lower(Challenge.title))).all())
    categories = {
        cat.name.lower(): cat.id
        for cat in db.scalars(
            select(Category).where(
                Category.user_id.is_(None),
                Category.type == CategoryType.EXPENSE,
            )
        ).all()
    }
    now = datetime.now(UTC)
    today = now.date()

    starter_challenges = (
        {
            "title": "7 Days Without Food Delivery",
            "description": "No food delivery expenses logged for 7 days. Cook at home and save!",
            "category_name": "Food Delivery & Dining",
            "max_amount": Decimal("0.00"),
            "duration_days": 7,
            "available_from": today - timedelta(days=3),
            "available_until": today + timedelta(days=14),
            "points_reward": 20,
            "is_active": True,
        },
        {
            "title": "Zero-Impulse Week",
            "description": "Limit shopping expenses to zero non-essential items for 7 days.",
            "category_name": "Shopping",
            "max_amount": Decimal("0.00"),
            "duration_days": 7,
            "available_from": today - timedelta(days=2),
            "available_until": today + timedelta(days=14),
            "points_reward": 20,
            "is_active": True,
        },
        {
            "title": "Save 10% on Weekend Leisure",
            "description": "Keep entertainment expenses under 100 RON over the next 3 days.",
            "category_name": "Entertainment",
            "max_amount": Decimal("100.00"),
            "duration_days": 3,
            "available_from": today - timedelta(days=1),
            "available_until": today + timedelta(days=10),
            "points_reward": 20,
            "is_active": True,
        },
        {
            "title": "Budget Guardian",
            "description": "Stay under 100% on all set category budgets this month.",
            "category_name": None,
            "max_amount": Decimal("1500.00"),
            "duration_days": 30,
            "available_from": today - timedelta(days=35),
            "available_until": today - timedelta(days=4),
            "points_reward": 50,
            "is_active": False,
        },
    )

    inserted = 0
    created_map: dict[str, Challenge] = {}
    for item in starter_challenges:
        title = str(item["title"])
        if title.lower() in existing_titles:
            continue
        cat_name = item["category_name"]
        category_id = categories.get(str(cat_name).lower()) if cat_name is not None else None
        challenge = Challenge(
            created_by=moderator.id,
            title=title,
            description=str(item["description"]),
            category_id=category_id,
            max_amount=item["max_amount"],
            duration_days=int(item["duration_days"]),
            available_from=item["available_from"],
            available_until=item["available_until"],
            points_reward=int(item["points_reward"]),
            is_active=bool(item["is_active"]),
        )
        db.add(challenge)
        db.flush()
        created_map[title] = challenge
        inserted += 1

    if created_map:
        students = list(
            db.scalars(
                select(User).where(
                    func.lower(User.email).in_(
                        [
                            "andrei.m@balanceup.app",
                            "ioana.t@balanceup.app",
                            "simona.v@balanceup.app",
                        ]
                    )
                )
            ).all()
        )
        food_ch = created_map.get("7 Days Without Food Delivery")
        if food_ch is not None and len(students) >= 2:
            db.add(
                UserChallenge(
                    user_id=students[0].id,
                    challenge_id=food_ch.id,
                    started_at=now - timedelta(days=2),
                    ends_at=now + timedelta(days=5),
                    status=ChallengeStatus.ACTIVE,
                )
            )
            db.add(
                UserChallenge(
                    user_id=students[1].id,
                    challenge_id=food_ch.id,
                    started_at=now - timedelta(days=2),
                    ends_at=now + timedelta(days=5),
                    status=ChallengeStatus.FAILED,
                    finished_at=now - timedelta(days=1),
                )
            )
        guardian_ch = created_map.get("Budget Guardian")
        if guardian_ch is not None and len(students) >= 3:
            db.add(
                UserChallenge(
                    user_id=students[0].id,
                    challenge_id=guardian_ch.id,
                    started_at=now - timedelta(days=34),
                    ends_at=now - timedelta(days=4),
                    status=ChallengeStatus.COMPLETED,
                    finished_at=now - timedelta(days=4),
                )
            )
            db.add(
                UserChallenge(
                    user_id=students[2].id,
                    challenge_id=guardian_ch.id,
                    started_at=now - timedelta(days=34),
                    ends_at=now - timedelta(days=4),
                    status=ChallengeStatus.FAILED,
                    finished_at=now - timedelta(days=10),
                )
            )

    db.flush()
    return inserted


def main() -> None:
    """Seed default categories, badges, users, starter articles, advisors, and challenges."""
    with SessionLocal() as db:
        inserted_categories = seed_default_categories(db)
        inserted_badges = seed_default_badges(db)
        inserted_users = seed_default_users(db)
        inserted_articles = seed_default_articles(db)
        inserted_advisors = seed_default_advisors(db)
        inserted_challenges = seed_default_challenges(db)
        db.commit()
    print(
        f"Seeded {inserted_categories} default global categories, "
        f"{inserted_badges} default badges, {inserted_users} default users, "
        f"{inserted_articles} default articles, {inserted_advisors} advisor profiles, "
        f"and {inserted_challenges} starter challenges."
    )


if __name__ == "__main__":
    main()
