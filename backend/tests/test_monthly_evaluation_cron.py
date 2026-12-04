from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.enums import CategoryType, ChallengeStatus, PointsReason, UserRole
from app.models.finance import Category, MonthlyBudget, Transaction
from app.models.gamification import Challenge, PointsLedger, UserBadge, UserChallenge
from app.models.user import User
from app.services.gamification_service import RECURRING_BUDGET_MONTH, get_user_total_points
from app.services.monthly_evaluation_service import (
    evaluate_month_for_user,
    get_previous_month_start,
    run_monthly_evaluation,
)


def _create_user(
    db: Session,
    *,
    email: str,
    role: UserRole = UserRole.USER,
    is_active: bool = True,
) -> User:
    user = User(
        email=email,
        display_name="Cron Test User",
        password_hash=hash_password("password123"),
        role=role,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _get_global_category(db: Session, name: str, cat_type: CategoryType) -> Category:
    category = db.scalar(
        select(Category).where(
            Category.user_id.is_(None),
            Category.name == name,
            Category.type == cat_type,
        )
    )
    assert category is not None
    return category


def test_get_previous_month_start_handles_year_boundary() -> None:
    assert get_previous_month_start(date(2026, 1, 15)) == date(2025, 12, 1)
    assert get_previous_month_start(date(2026, 12, 4)) == date(2026, 11, 1)
    assert get_previous_month_start(date(2026, 3, 1)) == date(2026, 2, 1)


def test_monthly_evaluation_eligibility_and_idempotency(db_session: Session) -> None:
    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)
    entertainment = _get_global_category(db_session, "Entertainment", CategoryType.EXPENSE)
    target_month = date(2026, 10, 1)

    # 1. Eligible user: has recurring budgets, logged tx in Oct 2026, spent <= 100% per category
    eligible_user = _create_user(db_session, email="cron-eligible@example.com")
    db_session.add_all(
        [
            MonthlyBudget(
                user_id=eligible_user.id,
                category_id=groceries.id,
                month=RECURRING_BUDGET_MONTH,
                limit_amount=Decimal("600.00"),
            ),
            MonthlyBudget(
                user_id=eligible_user.id,
                category_id=entertainment.id,
                month=RECURRING_BUDGET_MONTH,
                limit_amount=Decimal("200.00"),
            ),
            Transaction(
                user_id=eligible_user.id,
                category_id=groceries.id,
                amount=Decimal("600.00"),  # Exactly 100% -> still within budget
                transaction_date=date(2026, 10, 14),
                description="Groceries",
            ),
            Transaction(
                user_id=eligible_user.id,
                category_id=entertainment.id,
                amount=Decimal("100.00"),
                transaction_date=date(2026, 10, 20),
                description="Cinema",
            ),
        ]
    )

    # 2. Ineligible: no budgets defined
    no_budget_user = _create_user(db_session, email="cron-no-budget@example.com")
    db_session.add(
        Transaction(
            user_id=no_budget_user.id,
            category_id=groceries.id,
            amount=Decimal("50.00"),
            transaction_date=date(2026, 10, 5),
            description="Snack",
        )
    )

    # 3. Ineligible: has budgets, but 0 transactions in target month
    no_tx_user = _create_user(db_session, email="cron-no-tx@example.com")
    db_session.add(
        MonthlyBudget(
            user_id=no_tx_user.id,
            category_id=groceries.id,
            month=RECURRING_BUDGET_MONTH,
            limit_amount=Decimal("500.00"),
        )
    )

    # 4. Ineligible: exceeded one category budget (> 100%)
    over_budget_user = _create_user(db_session, email="cron-over-budget@example.com")
    db_session.add_all(
        [
            MonthlyBudget(
                user_id=over_budget_user.id,
                category_id=groceries.id,
                month=RECURRING_BUDGET_MONTH,
                limit_amount=Decimal("500.00"),
            ),
            MonthlyBudget(
                user_id=over_budget_user.id,
                category_id=entertainment.id,
                month=RECURRING_BUDGET_MONTH,
                limit_amount=Decimal("100.00"),
            ),
            Transaction(
                user_id=over_budget_user.id,
                category_id=groceries.id,
                amount=Decimal("100.00"),
                transaction_date=date(2026, 10, 10),
                description="Groceries",
            ),
            Transaction(
                user_id=over_budget_user.id,
                category_id=entertainment.id,
                amount=Decimal("150.00"),  # Exceeded 100 RON limit
                transaction_date=date(2026, 10, 12),
                description="Concert",
            ),
        ]
    )

    # 5. Inactive user: skipped
    inactive_user = _create_user(db_session, email="cron-inactive@example.com", is_active=False)
    db_session.add_all(
        [
            MonthlyBudget(
                user_id=inactive_user.id,
                category_id=groceries.id,
                month=RECURRING_BUDGET_MONTH,
                limit_amount=Decimal("500.00"),
            ),
            Transaction(
                user_id=inactive_user.id,
                category_id=groceries.id,
                amount=Decimal("100.00"),
                transaction_date=date(2026, 10, 10),
                description="Groceries",
            ),
        ]
    )
    db_session.commit()

    # First run
    first_result = run_monthly_evaluation(db_session, period_month=target_month)
    assert first_result.period_month == target_month
    assert first_result.users_awarded >= 1

    assert get_user_total_points(db_session, eligible_user.id) == 50
    assert get_user_total_points(db_session, no_budget_user.id) == 0
    assert get_user_total_points(db_session, no_tx_user.id) == 0
    assert get_user_total_points(db_session, over_budget_user.id) == 0
    assert get_user_total_points(db_session, inactive_user.id) == 0

    # Second run for the same month must be completely idempotent (no double-award)
    second_result = run_monthly_evaluation(db_session, period_month=target_month)
    assert second_result.users_awarded == 0
    assert second_result.users_already_awarded >= 1
    assert get_user_total_points(db_session, eligible_user.id) == 50

    ledger_entries = db_session.scalars(
        select(PointsLedger).where(
            PointsLedger.user_id == eligible_user.id,
            PointsLedger.reason == PointsReason.MONTHLY_BUDGET,
            PointsLedger.period_month == target_month,
        )
    ).all()
    assert len(ledger_entries) == 1

    # Second consecutive eligible month reaches 100 pts and unlocks Novice Saver badge
    nov_month = date(2026, 11, 1)
    db_session.add(
        Transaction(
            user_id=eligible_user.id,
            category_id=groceries.id,
            amount=Decimal("300.00"),
            transaction_date=date(2026, 11, 15),
            description="November groceries",
        )
    )
    db_session.commit()

    outcome, new_badges = evaluate_month_for_user(db_session, eligible_user, nov_month)
    db_session.commit()
    assert outcome == "awarded"
    assert new_badges >= 1
    assert get_user_total_points(db_session, eligible_user.id) == 100

    awarded_badge_ids = db_session.scalars(
        select(UserBadge.badge_id).where(UserBadge.user_id == eligible_user.id)
    ).all()
    assert len(awarded_badge_ids) >= 1


def test_monthly_evaluation_cron_settles_expired_challenges(db_session: Session) -> None:
    moderator = _create_user(db_session, email="cron-mod@example.com", role=UserRole.MODERATOR)
    user = _create_user(db_session, email="cron-challenger@example.com")
    now = datetime(2026, 12, 4, 12, 0, tzinfo=UTC)

    challenge = Challenge(
        created_by=moderator.id,
        title="No Spend Week",
        category_id=None,
        max_amount=Decimal("100.00"),
        duration_days=7,
        available_from=date(2026, 11, 1),
        available_until=date(2026, 12, 31),
        points_reward=25,
        is_active=True,
    )
    db_session.add(challenge)
    db_session.flush()

    participation = UserChallenge(
        user_id=user.id,
        challenge_id=challenge.id,
        started_at=now - timedelta(days=10),
        ends_at=now - timedelta(days=3),
        status=ChallengeStatus.ACTIVE,
    )
    db_session.add(participation)
    db_session.commit()

    result = run_monthly_evaluation(db_session, now_utc=now)
    assert result.period_month == date(2026, 11, 1)
    assert result.challenges_settled >= 1

    db_session.refresh(participation)
    assert participation.status == ChallengeStatus.COMPLETED
    assert get_user_total_points(db_session, user.id) == 25
