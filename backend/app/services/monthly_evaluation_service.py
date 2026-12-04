from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.enums import PointsReason
from app.models.finance import MonthlyBudget, Transaction
from app.models.gamification import PointsLedger
from app.models.user import User
from app.schemas.gamification import MonthlyEvaluationResult
from app.services.gamification_service import (
    MONTHLY_BUDGET_REWARD_POINTS,
    RECURRING_BUDGET_MONTH,
    award_points,
    evaluate_and_award_badges,
    evaluate_user_challenges,
)

UserMonthlyOutcome = Literal["awarded", "already_awarded", "ineligible"]


def get_previous_month_start(reference_date: date | None = None) -> date:
    """Return the first day of the previous completed calendar month."""
    ref = reference_date or datetime.now(UTC).date()
    if ref.month == 1:
        return date(ref.year - 1, 12, 1)
    return date(ref.year, ref.month - 1, 1)


def _next_month_start(month_start: date) -> date:
    if month_start.month == 12:
        return date(month_start.year + 1, 1, 1)
    return date(month_start.year, month_start.month + 1, 1)


def evaluate_month_for_user(
    db: Session,
    user: User,
    period_month: date,
) -> tuple[UserMonthlyOutcome, int]:
    """Evaluate a user's budget discipline for a completed calendar month and award +50 pts.

    Eligibility criteria ([BE8, C6, T6]):
    1. User has at least 1 recurring category budget defined.
    2. User logged at least 1 transaction during ``period_month``.
    3. Spending in every defined category (and total budgeted spending) stayed <= 100% of limit.
    """
    normalized_month = date(period_month.year, period_month.month, 1)
    next_month = _next_month_start(normalized_month)

    existing_award = db.scalar(
        select(PointsLedger.id).where(
            PointsLedger.user_id == user.id,
            PointsLedger.reason == PointsReason.MONTHLY_BUDGET,
            PointsLedger.period_month == normalized_month,
        )
    )
    if existing_award is not None:
        new_badges = evaluate_and_award_badges(db, user)
        return "already_awarded", len(new_badges)

    budgets = list(
        db.scalars(
            select(MonthlyBudget).where(
                MonthlyBudget.user_id == user.id,
                MonthlyBudget.month == RECURRING_BUDGET_MONTH,
            )
        ).all()
    )
    if not budgets:
        return "ineligible", 0

    tx_count = int(
        db.scalar(
            select(func.count(Transaction.id)).where(
                Transaction.user_id == user.id,
                Transaction.transaction_date >= normalized_month,
                Transaction.transaction_date < next_month,
            )
        )
        or 0
    )
    if tx_count == 0:
        return "ineligible", 0

    spending_rows = db.execute(
        select(Transaction.category_id, func.coalesce(func.sum(Transaction.amount), 0))
        .where(
            Transaction.user_id == user.id,
            Transaction.transaction_date >= normalized_month,
            Transaction.transaction_date < next_month,
        )
        .group_by(Transaction.category_id)
    ).all()
    spending_map = {category_id: Decimal(total) for category_id, total in spending_rows}

    total_limit = Decimal("0.00")
    total_spent = Decimal("0.00")
    for budget in budgets:
        spent = spending_map.get(budget.category_id, Decimal("0.00"))
        if spent > budget.limit_amount:
            return "ineligible", 0
        total_limit += budget.limit_amount
        total_spent += spent

    if total_spent > total_limit:
        return "ineligible", 0

    ledger_entry = award_points(
        db,
        user_id=user.id,
        points_delta=MONTHLY_BUDGET_REWARD_POINTS,
        reason=PointsReason.MONTHLY_BUDGET,
        period_month=normalized_month,
        note=f"Monthly budget routine completed for {normalized_month.strftime('%Y-%m')}",
    )
    new_badges = evaluate_and_award_badges(db, user)

    if ledger_entry is None:
        return "already_awarded", len(new_badges)
    return "awarded", len(new_badges)


def run_monthly_evaluation(
    db: Session,
    *,
    period_month: date | None = None,
    now_utc: datetime | None = None,
) -> MonthlyEvaluationResult:
    """Evaluate all active users for the target completed month and settle expired challenges."""
    current_utc = now_utc or datetime.now(UTC)
    if current_utc.tzinfo is None:
        current_utc = current_utc.replace(tzinfo=UTC)

    target_month = (
        date(period_month.year, period_month.month, 1)
        if period_month is not None
        else get_previous_month_start(current_utc.date())
    )

    active_users = list(
        db.scalars(select(User).where(User.is_active.is_(True)).order_by(User.id.asc())).all()
    )

    users_awarded = 0
    users_already_awarded = 0
    users_ineligible = 0
    challenges_settled = 0
    badges_awarded = 0

    for user in active_users:
        settled = evaluate_user_challenges(db, user, now_utc=current_utc)
        challenges_settled += len(settled)

        outcome, new_badge_count = evaluate_month_for_user(db, user, target_month)
        badges_awarded += new_badge_count
        if outcome == "awarded":
            users_awarded += 1
        elif outcome == "already_awarded":
            users_already_awarded += 1
        else:
            users_ineligible += 1

    db.commit()

    return MonthlyEvaluationResult(
        period_month=target_month,
        users_evaluated=len(active_users),
        users_awarded=users_awarded,
        users_already_awarded=users_already_awarded,
        users_ineligible=users_ineligible,
        challenges_settled=challenges_settled,
        badges_awarded=badges_awarded,
    )
