"""Scenario demo accounts and mock data seeder for BalanceUp presentations (S1-S6)."""

import argparse
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.seed import (
    ADMIN_PASSWORD_HASH,
    MODERATOR_PASSWORD_HASH,
    STUDENT_PASSWORD_HASH,
    seed_default_advisors,
    seed_default_articles,
    seed_default_badges,
    seed_default_categories,
    seed_default_challenges,
    seed_default_users,
)
from app.models.consultation import ConsultationRequest, Payment
from app.models.enums import (
    CategoryType,
    ChallengeStatus,
    ConsultationStatus,
    GoalStatus,
    PaymentStatus,
    PointsReason,
    UserRole,
    VerificationStatus,
)
from app.models.finance import Category, MonthlyBudget, SavingsGoal, Transaction
from app.models.gamification import Challenge, PointsLedger, UserBadge, UserChallenge
from app.models.user import ModeratorProfile, User
from app.services.budget_service import RECURRING_BUDGET_MONTH
from app.services.gamification_service import (
    MONTHLY_BUDGET_REWARD_POINTS,
    award_points,
    evaluate_and_award_badges,
)

SCENARIO_STUDENT_EMAILS: tuple[str, ...] = (
    "andrei.m@balanceup.app",
    "ioana.t@balanceup.app",
    "simona.v@balanceup.app",
    "vlad.p@balanceup.app",
    "bogdan.k@balanceup.app",
)

PENDING_MODERATOR_EMAIL = "victor.stanescu@balanceup.app"


@dataclass(frozen=True)
class TxSpec:
    category: str
    amount: str
    tx_date: date
    description: str


@dataclass(frozen=True)
class BudgetSpec:
    category: str
    limit: str
    threshold: int = 80


@dataclass(frozen=True)
class GoalSpec:
    name: str
    target: str
    saved: str
    deadline: date | None
    status: GoalStatus


def _shift_month(month_start: date, delta_months: int) -> date:
    zero_based = (month_start.year * 12 + (month_start.month - 1)) + delta_months
    year, month_idx = divmod(zero_based, 12)
    return date(year, month_idx + 1, 1)


def _day_in_month(month_start: date, day: int) -> date:
    return date(month_start.year, month_start.month, min(day, 28))


def _current_month_day(current_month: date, today: date, days_ago: int) -> date:
    return max(current_month, today - timedelta(days=days_ago))


def _migrate_legacy_moderator(db: Session) -> None:
    """Upgrade legacy moderator@balanceup.app row to mihai.radulescu@balanceup.app if present."""
    mihai = db.scalar(select(User).where(func.lower(User.email) == "mihai.radulescu@balanceup.app"))
    if mihai is not None:
        return

    legacy = db.scalar(select(User).where(func.lower(User.email) == "moderator@balanceup.app"))
    if legacy is None:
        return

    legacy.email = "mihai.radulescu@balanceup.app"
    legacy.display_name = "Mihai Radulescu"
    legacy.password_hash = MODERATOR_PASSWORD_HASH
    db.execute(
        update(ConsultationRequest)
        .where(func.lower(ConsultationRequest.moderator_contact) == "moderator@balanceup.app")
        .values(moderator_contact="mihai.radulescu@balanceup.app")
    )
    db.flush()


def _upsert_user(
    db: Session,
    *,
    email: str,
    password_hash: str,
    display_name: str,
    role: UserRole,
    is_active: bool,
    current_streak_days: int,
    last_activity_date: date | None,
    reset: bool,
) -> User:
    user = db.scalar(select(User).where(func.lower(User.email) == email.lower()))
    if user is None:
        user = User(
            email=email,
            password_hash=password_hash,
            display_name=display_name,
            role=role,
            is_active=is_active,
            current_streak_days=current_streak_days,
            last_activity_date=last_activity_date,
        )
        db.add(user)
        db.flush()
        return user

    if reset:
        user.password_hash = password_hash
        user.display_name = display_name
        user.role = role
        user.is_active = is_active
        user.current_streak_days = current_streak_days
        user.last_activity_date = last_activity_date
        db.flush()
    return user


def _clear_user_demo_records(db: Session, user_id: int) -> None:
    """Remove personal financial, gamification, and student enrollment records for a demo user."""
    consultation_ids = list(
        db.scalars(
            select(ConsultationRequest.id).where(ConsultationRequest.user_id == user_id)
        ).all()
    )
    if consultation_ids:
        db.execute(delete(Payment).where(Payment.consultation_request_id.in_(consultation_ids)))
        db.execute(delete(ConsultationRequest).where(ConsultationRequest.id.in_(consultation_ids)))

    db.execute(
        delete(PointsLedger).where(
            PointsLedger.user_id == user_id,
            PointsLedger.reversal_of_id.is_not(None),
        )
    )
    db.execute(delete(PointsLedger).where(PointsLedger.user_id == user_id))
    db.execute(delete(UserChallenge).where(UserChallenge.user_id == user_id))
    db.execute(delete(UserBadge).where(UserBadge.user_id == user_id))
    db.execute(delete(Transaction).where(Transaction.user_id == user_id))
    db.execute(delete(MonthlyBudget).where(MonthlyBudget.user_id == user_id))
    db.execute(delete(SavingsGoal).where(SavingsGoal.user_id == user_id))
    db.flush()


def _refresh_challenge_windows(db: Session, today: date) -> dict[str, Challenge]:
    """Ensure starter challenges have fresh availability dates relative to today."""
    windows: dict[str, tuple[date, date, bool]] = {
        "7 Days Without Food Delivery": (
            today - timedelta(days=3),
            today + timedelta(days=14),
            True,
        ),
        "Zero-Impulse Week": (today - timedelta(days=2), today + timedelta(days=14), True),
        "Save 10% on Weekend Leisure": (
            today - timedelta(days=1),
            today + timedelta(days=10),
            True,
        ),
        "Budget Guardian": (today - timedelta(days=35), today - timedelta(days=4), False),
    }
    challenges_by_title: dict[str, Challenge] = {}
    for challenge in db.scalars(select(Challenge)).all():
        challenges_by_title[challenge.title] = challenge
        if challenge.title in windows:
            avail_from, avail_until, active = windows[challenge.title]
            challenge.available_from = avail_from
            challenge.available_until = avail_until
            challenge.is_active = active
            if challenge.title == "Budget Guardian":
                challenge.max_amount = Decimal("3000.00")
                challenge.description = (
                    "Stay under 3,000 RON total spending across all categories this month."
                )
    db.flush()
    return challenges_by_title


def _seed_pending_moderator(db: Session, *, reset: bool) -> None:
    """Create or restore the pending moderator applicant for S6 accreditation approval."""
    pending_user = _upsert_user(
        db,
        email=PENDING_MODERATOR_EMAIL,
        password_hash=MODERATOR_PASSWORD_HASH,
        display_name="Victor Stanescu",
        role=UserRole.USER,
        is_active=True,
        current_streak_days=0,
        last_activity_date=None,
        reset=reset,
    )
    profile = db.get(ModeratorProfile, pending_user.id)
    highlights = [
        "Quarterly student income & freelance tax checklist",
        "Part-time contract & scholarship budgeting blueprint",
        "1-on-1 Q&A follow-up on expense optimization",
    ]
    if profile is None:
        db.add(
            ModeratorProfile(
                user_id=pending_user.id,
                headline="Student Cashflow & Tax Advisor",
                specialization="Part-Time Income & Tax Planning",
                experience_years=3,
                bio=(
                    "Helping working students organize freelance invoices, part-time paychecks, "
                    "and monthly savings targets without stress."
                ),
                education="B.Sc. in Accounting & MIS (ASE Bucharest).",
                accreditation_details="CECCAR Certified Accountant #44821, Financial Mentor.",
                methodology="Cashflow bucket planning and tax-buffer allocation.",
                plan_title="Part-Time Student Tax & Cashflow Kit",
                plan_duration_value=30,
                plan_duration_unit="days",
                plan_highlights=highlights,
                consultation_price=Decimal("110.00"),
                consultation_duration_min=45,
                availability_notes="Tue, Thu 17:00-20:00 EET",
                is_listed=True,
                verification_status=VerificationStatus.PENDING,
                verified_by=None,
                verified_at=None,
            )
        )
    elif reset:
        profile.verification_status = VerificationStatus.PENDING
        profile.verified_by = None
        profile.verified_at = None
        profile.is_listed = True
    db.flush()


def _load_global_categories(db: Session) -> dict[str, Category]:
    categories = db.scalars(select(Category).where(Category.user_id.is_(None))).all()
    return {cat.name.lower(): cat for cat in categories}


def _insert_transactions(
    db: Session,
    user: User,
    categories: dict[str, Category],
    specs: list[TxSpec],
) -> None:
    for item in specs:
        cat = categories[item.category.lower()]
        db.add(
            Transaction(
                user_id=user.id,
                category_id=cat.id,
                amount=Decimal(item.amount),
                transaction_date=item.tx_date,
                description=item.description,
                imported_from_csv=False,
            )
        )


def _insert_budgets(
    db: Session,
    user: User,
    categories: dict[str, Category],
    specs: list[BudgetSpec],
) -> None:
    for item in specs:
        cat = categories[item.category.lower()]
        db.add(
            MonthlyBudget(
                user_id=user.id,
                category_id=cat.id,
                month=RECURRING_BUDGET_MONTH,
                limit_amount=Decimal(item.limit),
                alert_threshold_pct=item.threshold,
            )
        )


def _insert_goals(db: Session, user: User, specs: list[GoalSpec]) -> None:
    for item in specs:
        db.add(
            SavingsGoal(
                user_id=user.id,
                name=item.name,
                target_amount=Decimal(item.target),
                saved_amount=Decimal(item.saved),
                deadline=item.deadline,
                status=item.status,
            )
        )


def _insert_completed_review(
    db: Session,
    *,
    student: User,
    advisor_email: str,
    message: str,
    rating: str,
    comment: str,
    now: datetime,
) -> None:
    advisor = db.scalar(select(User).where(func.lower(User.email) == advisor_email.lower()))
    if advisor is None:
        return
    profile = db.get(ModeratorProfile, advisor.id)
    if profile is None:
        return
    price = profile.consultation_price or Decimal("99.00")
    starts_at = now - timedelta(days=90)
    ends_at = now - timedelta(days=2)
    consultation = ConsultationRequest(
        user_id=student.id,
        moderator_id=advisor.id,
        message=message,
        status=ConsultationStatus.COMPLETED,
        user_contact=student.email,
        moderator_contact=advisor.email,
        responded_at=starts_at,
        completed_at=ends_at,
        plan_title_snapshot=profile.plan_title,
        plan_highlights_snapshot=list(profile.plan_highlights),
        plan_price_snapshot=price,
        plan_currency_snapshot="RON",
        plan_duration_value_snapshot=profile.plan_duration_value,
        plan_duration_unit_snapshot=profile.plan_duration_unit,
        starts_at=starts_at,
        ends_at=ends_at,
        review_rating=Decimal(rating),
        review_comment=comment,
        review_created_at=now - timedelta(days=1),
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
            paid_at=starts_at,
        )
    )


def _insert_active_enrollment(
    db: Session,
    *,
    student: User,
    advisor_email: str,
    message: str,
    now: datetime,
) -> None:
    advisor = db.scalar(select(User).where(func.lower(User.email) == advisor_email.lower()))
    if advisor is None:
        return
    profile = db.get(ModeratorProfile, advisor.id)
    if profile is None:
        return
    price = profile.consultation_price or Decimal("120.00")
    starts_at = now - timedelta(days=5)
    ends_at = now + timedelta(days=25)
    consultation = ConsultationRequest(
        user_id=student.id,
        moderator_id=advisor.id,
        message=message,
        status=ConsultationStatus.CONFIRMED,
        user_contact=student.email,
        moderator_contact=advisor.email,
        responded_at=starts_at,
        plan_title_snapshot=profile.plan_title,
        plan_highlights_snapshot=list(profile.plan_highlights),
        plan_price_snapshot=price,
        plan_currency_snapshot="RON",
        plan_duration_value_snapshot=profile.plan_duration_value,
        plan_duration_unit_snapshot=profile.plan_duration_unit,
        starts_at=starts_at,
        ends_at=ends_at,
    )
    db.add(consultation)
    db.flush()
    db.add(
        Payment(
            consultation_request_id=consultation.id,
            provider="mock_stripe",
            provider_payment_id=f"mock_active_{consultation.id}_{advisor.id}_{student.id}",
            amount=price,
            currency="RON",
            status=PaymentStatus.SUCCEEDED,
            paid_at=starts_at,
        )
    )


def _seed_andrei(
    db: Session,
    *,
    categories: dict[str, Category],
    challenges: dict[str, Challenge],
    today: date,
    now: datetime,
    reset: bool,
) -> None:
    """Seed Andrei M.: primary student demo for S1 dashboard, S2 budgets/goals, S3, S4, S5."""
    user = _upsert_user(
        db,
        email="andrei.m@balanceup.app",
        password_hash=STUDENT_PASSWORD_HASH,
        display_name="Andrei M.",
        role=UserRole.USER,
        is_active=True,
        current_streak_days=6,
        last_activity_date=today - timedelta(days=1),
        reset=reset,
    )
    has_tx = db.scalar(select(Transaction.id).where(Transaction.user_id == user.id).limit(1))
    if not reset and has_tx is not None:
        return

    _clear_user_demo_records(db, user.id)
    user.current_streak_days = 6
    user.last_activity_date = today - timedelta(days=1)

    m0 = date(today.year, today.month, 1)
    m1 = _shift_month(m0, -1)
    m2 = _shift_month(m0, -2)
    m3 = _shift_month(m0, -3)
    m4 = _shift_month(m0, -4)

    txs = [
        # Historical months (S1 6-month cashflow trend + S3 monthly evaluation consistency)
        TxSpec("Scholarship", "1200.00", _day_in_month(m4, 5), "University scholarship"),
        TxSpec("Allowance", "1200.00", _day_in_month(m4, 7), "Monthly family support"),
        TxSpec("Housing & Rent", "850.00", _day_in_month(m4, 8), "Student apartment rent"),
        TxSpec("Groceries", "320.00", _day_in_month(m4, 15), "Monthly groceries"),
        TxSpec("Utilities", "170.00", _day_in_month(m4, 18), "Internet, phone & power"),
        TxSpec("Transportation", "110.00", _day_in_month(m4, 20), "Metro pass & rides"),
        TxSpec("Entertainment", "100.00", _day_in_month(m4, 24), "Concert & cinema"),
        TxSpec("Scholarship", "1200.00", _day_in_month(m3, 5), "University scholarship"),
        TxSpec("Allowance", "1250.00", _day_in_month(m3, 7), "Monthly family support"),
        TxSpec("Housing & Rent", "850.00", _day_in_month(m3, 8), "Student apartment rent"),
        TxSpec("Groceries", "350.00", _day_in_month(m3, 14), "Supermarket groceries"),
        TxSpec("Utilities", "180.00", _day_in_month(m3, 18), "Utilities & internet"),
        TxSpec("Transportation", "120.00", _day_in_month(m3, 21), "Transit & train ticket"),
        TxSpec("Entertainment", "120.00", _day_in_month(m3, 26), "Weekend leisure"),
        TxSpec("Scholarship", "1200.00", _day_in_month(m2, 5), "University scholarship"),
        TxSpec("Freelance", "1300.00", _day_in_month(m2, 10), "React component freelance gig"),
        TxSpec("Housing & Rent", "850.00", _day_in_month(m2, 8), "Student apartment rent"),
        TxSpec("Groceries", "290.00", _day_in_month(m2, 16), "Kaufland & Lidl groceries"),
        TxSpec("Utilities", "165.00", _day_in_month(m2, 18), "Utilities bill"),
        TxSpec("Transportation", "95.00", _day_in_month(m2, 20), "Metrorex student pass"),
        TxSpec("Entertainment", "80.00", _day_in_month(m2, 23), "Cinema & boardgames"),
        TxSpec("Scholarship", "1200.00", _day_in_month(m1, 5), "University scholarship"),
        TxSpec("Allowance", "800.00", _day_in_month(m1, 7), "Monthly family support"),
        TxSpec("Freelance", "600.00", _day_in_month(m1, 12), "UI design consulting"),
        TxSpec("Housing & Rent", "850.00", _day_in_month(m1, 8), "Student apartment rent"),
        TxSpec("Groceries", "310.00", _day_in_month(m1, 15), "Weekly groceries"),
        TxSpec("Utilities", "175.00", _day_in_month(m1, 18), "Electricity & Digi fiber"),
        TxSpec("Transportation", "100.00", _day_in_month(m1, 20), "Student transit pass"),
        TxSpec("Entertainment", "75.00", _day_in_month(m1, 25), "Museum & coffee"),
        # Current month (S1 KPIs, S2 thresholds, no Food Delivery in last 2 days for S4)
        TxSpec(
            "Scholarship",
            "1200.00",
            _current_month_day(m0, today, 12),
            "Merit university scholarship",
        ),
        TxSpec("Allowance", "800.00", _current_month_day(m0, today, 10), "Monthly family support"),
        TxSpec(
            "Freelance",
            "650.00",
            _current_month_day(m0, today, 4),
            "Landing page UI freelance milestone",
        ),
        TxSpec("Housing & Rent", "850.00", _current_month_day(m0, today, 11), "Apartment rent"),
        TxSpec("Groceries", "125.00", _current_month_day(m0, today, 9), "Kaufland groceries"),
        TxSpec("Utilities", "180.00", _current_month_day(m0, today, 8), "Electricity & internet"),
        TxSpec("Entertainment", "60.00", _current_month_day(m0, today, 7), "Cinema with friends"),
        TxSpec(
            "Transportation", "95.00", _current_month_day(m0, today, 6), "Metrorex student pass"
        ),
        TxSpec("Groceries", "115.00", _current_month_day(m0, today, 5), "Mega Image essentials"),
        TxSpec("Education", "110.00", _current_month_day(m0, today, 3), "Algorithms textbook"),
        TxSpec(
            "Subscriptions", "45.00", _current_month_day(m0, today, 2), "Spotify & cloud storage"
        ),
        TxSpec("Groceries", "100.00", _current_month_day(m0, today, 1), "Lidl fresh produce"),
    ]
    _insert_transactions(db, user, categories, txs)

    _insert_budgets(
        db,
        user,
        categories,
        [
            # 340 / 400 = 85% (warning_80 active -> editing 100->50 drops to 72.5% for S2.3)
            BudgetSpec("Groceries", "400.00", 80),
            # 180 / 250 = 72% (under_80 -> adding 25 RON triggers warning at 82% for S2.2)
            BudgetSpec("Utilities", "250.00", 80),
            BudgetSpec("Transportation", "150.00", 80),
            BudgetSpec("Entertainment", "150.00", 80),
        ],
    )

    _insert_goals(
        db,
        user,
        [
            GoalSpec(
                "Emergency Buffer",
                "1500.00",
                "950.00",
                today + timedelta(days=60),
                GoalStatus.ACTIVE,
            ),
            GoalSpec(
                "Summer Tech Laptop",
                "3200.00",
                "1200.00",
                today + timedelta(days=150),
                GoalStatus.ACTIVE,
            ),
            GoalSpec(
                "Exam Semester Books",
                "300.00",
                "300.00",
                today - timedelta(days=10),
                GoalStatus.ACHIEVED,
            ),
        ],
    )

    food_ch = challenges.get("7 Days Without Food Delivery")
    if food_ch is not None:
        db.add(
            UserChallenge(
                user_id=user.id,
                challenge_id=food_ch.id,
                started_at=now - timedelta(days=2),
                ends_at=now + timedelta(days=5),
                status=ChallengeStatus.ACTIVE,
            )
        )

    guardian_ch = challenges.get("Budget Guardian")
    if guardian_ch is not None:
        guardian_uc = UserChallenge(
            user_id=user.id,
            challenge_id=guardian_ch.id,
            started_at=now - timedelta(days=34),
            ends_at=now - timedelta(days=4),
            status=ChallengeStatus.COMPLETED,
            finished_at=now - timedelta(days=4),
        )
        db.add(guardian_uc)
        db.flush()
        award_points(
            db,
            user_id=user.id,
            points_delta=guardian_ch.points_reward,
            reason=PointsReason.CHALLENGE_COMPLETED,
            user_challenge_id=guardian_uc.id,
            note=f"Completed challenge: {guardian_ch.title}",
        )

    for past_month in (m2, m1):
        award_points(
            db,
            user_id=user.id,
            points_delta=MONTHLY_BUDGET_REWARD_POINTS,
            reason=PointsReason.MONTHLY_BUDGET,
            period_month=past_month,
            note=f"Monthly budget routine completed for {past_month.strftime('%Y-%m')}",
        )

    evaluate_and_award_badges(db, user)

    _insert_completed_review(
        db,
        student=user,
        advisor_email="mihai.radulescu@balanceup.app",
        message="Looking to organize my student rent and reduce weekend delivery spending.",
        rating="5.0",
        comment=(
            "The 3-Month Starter Plan helped me organize my rent and stop overspending on "
            "delivery. Super practical!"
        ),
        now=now,
    )
    _insert_completed_review(
        db,
        student=user,
        advisor_email="radu.ionescu@balanceup.app",
        message="Auditing my fixed monthly expenses and credit installments.",
        rating="5.0",
        comment=(
            "Helped me cut 220 RON/month from fixed subscriptions and map out a clear payoff plan."
        ),
        now=now,
    )
    db.flush()


def _seed_ioana(
    db: Session,
    *,
    categories: dict[str, Category],
    challenges: dict[str, Challenge],
    today: date,
    now: datetime,
    reset: bool,
) -> None:
    """Seed Ioana T.: exceeded budget & failed challenge showcase (S2, S4)."""
    user = _upsert_user(
        db,
        email="ioana.t@balanceup.app",
        password_hash=STUDENT_PASSWORD_HASH,
        display_name="Ioana T.",
        role=UserRole.USER,
        is_active=True,
        current_streak_days=3,
        last_activity_date=today - timedelta(days=1),
        reset=reset,
    )
    has_tx = db.scalar(select(Transaction.id).where(Transaction.user_id == user.id).limit(1))
    if not reset and has_tx is not None:
        return

    _clear_user_demo_records(db, user.id)
    user.current_streak_days = 3
    user.last_activity_date = today - timedelta(days=1)

    m0 = date(today.year, today.month, 1)
    m1 = _shift_month(m0, -1)

    txs = [
        TxSpec("Scholarship", "1000.00", _day_in_month(m1, 5), "University scholarship"),
        TxSpec("Allowance", "400.00", _day_in_month(m1, 8), "Family allowance"),
        TxSpec("Housing & Rent", "420.00", _day_in_month(m1, 9), "Dorm fee"),
        TxSpec("Groceries", "310.00", _day_in_month(m1, 14), "Carrefour & Lidl"),
        TxSpec("Food Delivery & Dining", "160.00", _day_in_month(m1, 19), "Coffee & lunch"),
        TxSpec("Transportation", "90.00", _day_in_month(m1, 22), "Student transit card"),
        # Current month: Food Delivery exceeds 200 RON budget AND breaks Food Delivery challenge
        TxSpec("Scholarship", "1000.00", _current_month_day(m0, today, 11), "Merit scholarship"),
        TxSpec("Allowance", "500.00", _current_month_day(m0, today, 9), "Family allowance"),
        TxSpec("Housing & Rent", "420.00", _current_month_day(m0, today, 10), "Dorm room fee"),
        TxSpec("Groceries", "160.00", _current_month_day(m0, today, 8), "Carrefour groceries"),
        TxSpec("Groceries", "120.00", _current_month_day(m0, today, 4), "Profi essentials"),
        TxSpec(
            "Food Delivery & Dining",
            "95.00",
            _current_month_day(m0, today, 5),
            "Tazz sushi order",
        ),
        TxSpec("Transportation", "75.00", _current_month_day(m0, today, 3), "Student transit card"),
        TxSpec(
            "Food Delivery & Dining",
            "80.00",
            _current_month_day(m0, today, 1),
            "Glovo late-night burger",
        ),
        TxSpec(
            "Food Delivery & Dining",
            "70.00",
            _current_month_day(m0, today, 1),
            "Bolt Food weekend lunch",
        ),
    ]
    _insert_transactions(db, user, categories, txs)

    _insert_budgets(
        db,
        user,
        categories,
        [
            BudgetSpec("Food Delivery & Dining", "200.00", 80),  # 245 / 200 = 122.5% exceeded
            BudgetSpec("Groceries", "350.00", 80),  # 280 / 350 = 80.0% warning
            BudgetSpec("Transportation", "150.00", 80),  # 75 / 150 = 50.0% on track
        ],
    )

    _insert_goals(
        db,
        user,
        [
            GoalSpec(
                "City Break in Vienna",
                "1200.00",
                "400.00",
                today + timedelta(days=90),
                GoalStatus.ACTIVE,
            ),
        ],
    )

    food_ch = challenges.get("7 Days Without Food Delivery")
    if food_ch is not None:
        db.add(
            UserChallenge(
                user_id=user.id,
                challenge_id=food_ch.id,
                started_at=now - timedelta(days=2),
                ends_at=now + timedelta(days=5),
                status=ChallengeStatus.FAILED,
                finished_at=now - timedelta(days=1),
            )
        )

    award_points(
        db,
        user_id=user.id,
        points_delta=MONTHLY_BUDGET_REWARD_POINTS,
        reason=PointsReason.MONTHLY_BUDGET,
        period_month=m1,
        note=f"Monthly budget routine completed for {m1.strftime('%Y-%m')}",
    )
    evaluate_and_award_badges(db, user)

    _insert_completed_review(
        db,
        student=user,
        advisor_email="elena.dumitru@balanceup.app",
        message="Need help building my first emergency buffer before exams.",
        rating="4.9",
        comment="Clear, actionable advice. Worth every leu.",
        now=now,
    )
    db.flush()


def _seed_simona(
    db: Session,
    *,
    categories: dict[str, Category],
    challenges: dict[str, Challenge],
    today: date,
    now: datetime,
    reset: bool,
) -> None:
    """Seed Simona V.: gamification milestone champion + active advisor plan (S3, S5)."""
    user = _upsert_user(
        db,
        email="simona.v@balanceup.app",
        password_hash=STUDENT_PASSWORD_HASH,
        display_name="Simona V.",
        role=UserRole.USER,
        is_active=True,
        current_streak_days=14,
        last_activity_date=today,
        reset=reset,
    )
    has_tx = db.scalar(select(Transaction.id).where(Transaction.user_id == user.id).limit(1))
    if not reset and has_tx is not None:
        return

    _clear_user_demo_records(db, user.id)
    user.current_streak_days = 14
    user.last_activity_date = today

    m0 = date(today.year, today.month, 1)
    past_months = [_shift_month(m0, -offset) for offset in (4, 3, 2, 1)]

    txs: list[TxSpec] = []
    for m in past_months:
        txs.extend(
            [
                TxSpec("Scholarship", "1200.00", _day_in_month(m, 5), "University scholarship"),
                TxSpec("Freelance", "1000.00", _day_in_month(m, 10), "Part-time tutoring"),
                TxSpec("Housing & Rent", "650.00", _day_in_month(m, 7), "Shared flat rent"),
                TxSpec("Groceries", "280.00", _day_in_month(m, 14), "Weekly groceries"),
                TxSpec("Utilities", "130.00", _day_in_month(m, 18), "Shared utilities"),
                TxSpec("Transportation", "80.00", _day_in_month(m, 20), "Transit pass"),
                TxSpec("Entertainment", "70.00", _day_in_month(m, 24), "Theater & books"),
            ]
        )

    txs.extend(
        [
            TxSpec(
                "Scholarship",
                "1200.00",
                _current_month_day(m0, today, 10),
                "University scholarship",
            ),
            TxSpec("Freelance", "1000.00", _current_month_day(m0, today, 7), "Math tutoring"),
            TxSpec(
                "Housing & Rent",
                "650.00",
                _current_month_day(m0, today, 9),
                "Shared apartment rent",
            ),
            TxSpec("Groceries", "260.00", _current_month_day(m0, today, 5), "Mega Image & Lidl"),
            TxSpec("Utilities", "120.00", _current_month_day(m0, today, 4), "Utilities share"),
            TxSpec("Transportation", "75.00", _current_month_day(m0, today, 3), "Metrorex pass"),
            TxSpec(
                "Entertainment",
                "45.00",
                _current_month_day(m0, today, 0),
                "Indie cinema ticket",
            ),
        ]
    )
    _insert_transactions(db, user, categories, txs)

    _insert_budgets(
        db,
        user,
        categories,
        [
            BudgetSpec("Groceries", "450.00", 80),
            BudgetSpec("Utilities", "200.00", 80),
            BudgetSpec("Entertainment", "150.00", 80),
            BudgetSpec("Transportation", "150.00", 80),
        ],
    )

    _insert_goals(
        db,
        user,
        [
            GoalSpec(
                "Erasmus Semester Fund",
                "5000.00",
                "3100.00",
                today + timedelta(days=180),
                GoalStatus.ACTIVE,
            ),
        ],
    )

    impulse_ch = challenges.get("Zero-Impulse Week")
    if impulse_ch is not None:
        db.add(
            UserChallenge(
                user_id=user.id,
                challenge_id=impulse_ch.id,
                started_at=now - timedelta(days=2),
                ends_at=now + timedelta(days=5),
                status=ChallengeStatus.ACTIVE,
            )
        )

    weekend_ch = challenges.get("Save 10% on Weekend Leisure")
    if weekend_ch is not None:
        db.add(
            UserChallenge(
                user_id=user.id,
                challenge_id=weekend_ch.id,
                started_at=now - timedelta(days=1),
                ends_at=now + timedelta(days=2),
                status=ChallengeStatus.ACTIVE,
            )
        )

    guardian_ch = challenges.get("Budget Guardian")
    if guardian_ch is not None:
        guardian_uc = UserChallenge(
            user_id=user.id,
            challenge_id=guardian_ch.id,
            started_at=now - timedelta(days=34),
            ends_at=now - timedelta(days=4),
            status=ChallengeStatus.COMPLETED,
            finished_at=now - timedelta(days=4),
        )
        db.add(guardian_uc)
        db.flush()
        award_points(
            db,
            user_id=user.id,
            points_delta=guardian_ch.points_reward,
            reason=PointsReason.CHALLENGE_COMPLETED,
            user_challenge_id=guardian_uc.id,
            note=f"Completed challenge: {guardian_ch.title}",
        )

    for past_month in past_months:
        award_points(
            db,
            user_id=user.id,
            points_delta=MONTHLY_BUDGET_REWARD_POINTS,
            reason=PointsReason.MONTHLY_BUDGET,
            period_month=past_month,
            note=f"Monthly budget routine completed for {past_month.strftime('%Y-%m')}",
        )

    # 4 * 50 + 50 + 30 = 280 points (20 pts away from Budget Master 300 pts)
    award_points(
        db,
        user_id=user.id,
        points_delta=30,
        reason=PointsReason.ADMIN_ADJUSTMENT,
        note="14-day consistency milestone bonus",
    )
    evaluate_and_award_badges(db, user)

    _insert_completed_review(
        db,
        student=user,
        advisor_email="mihai.radulescu@balanceup.app",
        message="Want a realistic savings routine on a part-time student budget.",
        rating="4.8",
        comment="Practical and realistic. Built my first 500 RON emergency fund in 2 months.",
        now=now,
    )
    _insert_active_enrollment(
        db,
        student=user,
        advisor_email="elena.dumitru@balanceup.app",
        message="Building my Erasmus emergency buffer with automated monthly splits.",
        now=now,
    )
    db.flush()


def _seed_vlad(db: Session, *, reset: bool) -> None:
    """Seed Vlad P.: clean starter account for S1 CSV import and S6 role access denial."""
    user = _upsert_user(
        db,
        email="vlad.p@balanceup.app",
        password_hash=STUDENT_PASSWORD_HASH,
        display_name="Vlad P.",
        role=UserRole.USER,
        is_active=True,
        current_streak_days=0,
        last_activity_date=None,
        reset=reset,
    )
    if reset:
        _clear_user_demo_records(db, user.id)
        user.current_streak_days = 0
        user.last_activity_date = None
        db.flush()


def _seed_bogdan(
    db: Session,
    *,
    categories: dict[str, Category],
    today: date,
    reset: bool,
) -> None:
    """Seed Bogdan K.: suspended account for S6 user status management."""
    user = _upsert_user(
        db,
        email="bogdan.k@balanceup.app",
        password_hash=STUDENT_PASSWORD_HASH,
        display_name="Bogdan K.",
        role=UserRole.USER,
        is_active=False,
        current_streak_days=2,
        last_activity_date=today - timedelta(days=6),
        reset=reset,
    )
    has_tx = db.scalar(select(Transaction.id).where(Transaction.user_id == user.id).limit(1))
    if not reset and has_tx is not None:
        return

    _clear_user_demo_records(db, user.id)
    user.is_active = False
    user.current_streak_days = 2
    user.last_activity_date = today - timedelta(days=6)

    m0 = date(today.year, today.month, 1)
    _insert_transactions(
        db,
        user,
        categories,
        [
            TxSpec("Allowance", "600.00", _current_month_day(m0, today, 9), "Monthly allowance"),
            TxSpec("Shopping", "145.00", _current_month_day(m0, today, 7), "Online order"),
        ],
    )
    db.flush()


def _ensure_admin_and_moderators(db: Session) -> None:
    """Ensure core admin & verified moderators have expected passwords and active state."""
    admin = db.scalar(select(User).where(func.lower(User.email) == "admin@balanceup.app"))
    if admin is not None:
        admin.password_hash = ADMIN_PASSWORD_HASH
        admin.is_active = True
        admin.role = UserRole.ADMIN

    for mod_email in (
        "mihai.radulescu@balanceup.app",
        "elena.dumitru@balanceup.app",
        "radu.ionescu@balanceup.app",
    ):
        mod = db.scalar(select(User).where(func.lower(User.email) == mod_email))
        if mod is not None:
            mod.password_hash = MODERATOR_PASSWORD_HASH
            mod.is_active = True
            mod.role = UserRole.MODERATOR
    db.flush()


def seed_scenario_data(db: Session, *, reset: bool = False) -> dict[str, int]:
    """Seed all baseline entities and scenario demo accounts (S1-S6) idempotently."""
    today = datetime.now(UTC).date()
    now = datetime.now(UTC)

    _migrate_legacy_moderator(db)
    inserted_categories = seed_default_categories(db)
    inserted_badges = seed_default_badges(db)
    inserted_users = seed_default_users(db)
    _ensure_admin_and_moderators(db)
    inserted_articles = seed_default_articles(db)
    inserted_advisors = seed_default_advisors(db)
    inserted_challenges = seed_default_challenges(db)

    # Ensure advisor profiles are listed and approved on reset
    if reset:
        admin = db.scalar(select(User).where(func.lower(User.email) == "admin@balanceup.app"))
        for mod_email in (
            "mihai.radulescu@balanceup.app",
            "elena.dumitru@balanceup.app",
            "radu.ionescu@balanceup.app",
        ):
            mod = db.scalar(select(User).where(func.lower(User.email) == mod_email))
            if mod is not None:
                profile = db.get(ModeratorProfile, mod.id)
                if profile is not None:
                    profile.verification_status = VerificationStatus.APPROVED
                    profile.is_listed = True
                    if admin is not None and profile.verified_by is None:
                        profile.verified_by = admin.id
                        profile.verified_at = now

    categories = _load_global_categories(db)
    challenges = _refresh_challenge_windows(db, today)
    _seed_pending_moderator(db, reset=reset)

    _seed_andrei(
        db, categories=categories, challenges=challenges, today=today, now=now, reset=reset
    )
    _seed_ioana(db, categories=categories, challenges=challenges, today=today, now=now, reset=reset)
    _seed_simona(
        db, categories=categories, challenges=challenges, today=today, now=now, reset=reset
    )
    _seed_vlad(db, reset=reset)
    _seed_bogdan(db, categories=categories, today=today, reset=reset)

    # Ensure unused global categories are active and CategoryType import is referenced cleanly
    _ = or_, CategoryType
    db.flush()
    return {
        "categories": inserted_categories,
        "badges": inserted_badges,
        "users": inserted_users,
        "articles": inserted_articles,
        "advisors": inserted_advisors,
        "challenges": inserted_challenges,
    }


def main() -> None:
    """CLI entrypoint for seeding or resetting BalanceUp presentation scenario data."""
    parser = argparse.ArgumentParser(
        description="Seed BalanceUp scenario demo accounts and mock financial/gamification data."
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Reset demo scenario accounts back to their clean pre-presentation state.",
    )
    args = parser.parse_args()

    with SessionLocal() as db:
        summary = seed_scenario_data(db, reset=args.reset)
        db.commit()

    mode = "Reset & seeded" if args.reset else "Seeded"
    print(
        f"{mode} BalanceUp presentation scenario accounts "
        f"(new defaults: categories={summary['categories']}, badges={summary['badges']}, "
        f"users={summary['users']}, articles={summary['articles']}, "
        f"advisors={summary['advisors']}, challenges={summary['challenges']})."
    )


if __name__ == "__main__":
    main()
