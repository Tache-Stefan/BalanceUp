from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.enums import CategoryType, GoalStatus
from app.models.finance import Category, Transaction
from app.schemas.dashboard import (
    CategorySpendingBreakdownItem,
    DashboardBudgetSummary,
    DashboardResponse,
    DashboardSavingsGoalsSummary,
    DashboardSummary,
    MonthlyTrendPoint,
)
from app.schemas.transaction import TransactionResponse
from app.services.budget_service import list_monthly_budgets
from app.services.savings_goal_service import list_savings_goals
from app.services.transaction_service import list_transactions

TREND_MONTH_COUNT = 6
RECENT_TRANSACTIONS_LIMIT = 5


def shift_month_start(month_start: date, delta_months: int) -> date:
    """Shift a YYYY-MM-01 date by delta_months (positive or negative)."""
    zero_based_month = (month_start.year * 12 + (month_start.month - 1)) + delta_months
    year, month_index = divmod(zero_based_month, 12)
    return date(year, month_index + 1, 1)


def compute_savings_rate(total_income: Decimal, current_balance: Decimal) -> float:
    """Compute savings rate percentage relative to monthly income."""
    if total_income <= Decimal("0"):
        return 0.0
    return round(float((current_balance / total_income) * Decimal("100")), 1)


def _compute_share_percentage(part: Decimal, total: Decimal) -> float:
    if total <= Decimal("0"):
        return 0.0
    return round(float((part / total) * Decimal("100")), 1)


def _get_monthly_category_totals(
    db: Session,
    *,
    user_id: int,
    month_start: date,
    month_end_exclusive: date,
) -> tuple[
    Decimal,
    Decimal,
    int,
    list[str],
    list[CategorySpendingBreakdownItem],
]:
    stmt = (
        select(
            Category.id,
            Category.name,
            Category.type,
            func.coalesce(func.sum(Transaction.amount), 0),
            func.count(Transaction.id),
        )
        .join(Transaction.category)
        .where(
            Transaction.user_id == user_id,
            Transaction.transaction_date >= month_start,
            Transaction.transaction_date < month_end_exclusive,
        )
        .group_by(Category.id, Category.name, Category.type)
    )

    total_income = Decimal("0.00")
    total_spent = Decimal("0.00")
    income_tx_count = 0
    income_by_category: list[tuple[Decimal, str]] = []
    expense_rows: list[tuple[int, str, Decimal]] = []

    for cat_id, cat_name, cat_type, raw_total, tx_count in db.execute(stmt).all():
        amount = Decimal(raw_total)
        if cat_type == CategoryType.INCOME:
            total_income += amount
            income_tx_count += int(tx_count)
            income_by_category.append((amount, cat_name))
        else:
            total_spent += amount
            expense_rows.append((cat_id, cat_name, amount))

    income_by_category.sort(key=lambda item: (-item[0], item[1].lower()))
    top_income_categories = [name for _, name in income_by_category[:2]]

    expense_rows.sort(key=lambda item: (-item[2], item[1].lower()))
    breakdown = [
        CategorySpendingBreakdownItem(
            category_id=cat_id,
            category_name=cat_name,
            amount=amount,
            percentage_share=_compute_share_percentage(amount, total_spent),
        )
        for cat_id, cat_name, amount in expense_rows
    ]

    return total_income, total_spent, income_tx_count, top_income_categories, breakdown


def _get_monthly_trends(
    db: Session,
    *,
    user_id: int,
    target_month: date,
    months_count: int = TREND_MONTH_COUNT,
) -> list[MonthlyTrendPoint]:
    first_month = shift_month_start(target_month, -(months_count - 1))
    end_exclusive = shift_month_start(target_month, 1)

    month_bucket = func.date_trunc("month", Transaction.transaction_date).label("month_bucket")
    stmt = (
        select(
            month_bucket,
            Category.type,
            func.coalesce(func.sum(Transaction.amount), 0),
        )
        .join(Transaction.category)
        .where(
            Transaction.user_id == user_id,
            Transaction.transaction_date >= first_month,
            Transaction.transaction_date < end_exclusive,
        )
        .group_by(month_bucket, Category.type)
    )

    totals_by_month: dict[date, dict[CategoryType, Decimal]] = {}
    for bucket_value, cat_type, raw_total in db.execute(stmt).all():
        bucket_date = (
            bucket_value.date()
            if hasattr(bucket_value, "date")
            else date.fromisoformat(str(bucket_value)[:10])
        )
        normalized_month = date(bucket_date.year, bucket_date.month, 1)
        month_entry = totals_by_month.setdefault(
            normalized_month,
            {CategoryType.INCOME: Decimal("0.00"), CategoryType.EXPENSE: Decimal("0.00")},
        )
        month_entry[cat_type] = Decimal(raw_total)

    points: list[MonthlyTrendPoint] = []
    for offset in range(months_count):
        current_month = shift_month_start(first_month, offset)
        month_totals = totals_by_month.get(current_month)
        month_income = month_totals[CategoryType.INCOME] if month_totals else Decimal("0.00")
        month_spent = month_totals[CategoryType.EXPENSE] if month_totals else Decimal("0.00")
        points.append(
            MonthlyTrendPoint(
                month=current_month,
                month_key=f"{current_month.year:04d}-{current_month.month:02d}",
                total_income=month_income,
                total_spent=month_spent,
                net_balance=month_income - month_spent,
            )
        )
    return points


def get_dashboard_overview(
    db: Session,
    *,
    user_id: int,
    month: date,
) -> DashboardResponse:
    """Aggregate monthly KPIs, charts, budget alerts, savings goals, and recent transactions."""
    month_start = date(month.year, month.month, 1)
    next_month = shift_month_start(month_start, 1)
    month_last_day = next_month - timedelta(days=1)

    (
        total_income,
        total_spent,
        income_tx_count,
        top_income_categories,
        category_breakdown,
    ) = _get_monthly_category_totals(
        db,
        user_id=user_id,
        month_start=month_start,
        month_end_exclusive=next_month,
    )
    current_balance = total_income - total_spent
    summary = DashboardSummary(
        total_income=total_income,
        total_spent=total_spent,
        current_balance=current_balance,
        savings_rate_pct=compute_savings_rate(total_income, current_balance),
        income_transaction_count=income_tx_count,
        expense_category_count=len(category_breakdown),
        top_income_categories=top_income_categories,
    )

    monthly_trends = _get_monthly_trends(
        db,
        user_id=user_id,
        target_month=month_start,
        months_count=TREND_MONTH_COUNT,
    )

    budgets_overview = list_monthly_budgets(db, user_id=user_id, month=month_start)
    on_track_count = sum(1 for item in budgets_overview.budgets if item.alert_level == "under_80")
    warning_count = sum(1 for item in budgets_overview.budgets if item.alert_level == "warning_80")
    exceeded_count = sum(1 for item in budgets_overview.budgets if item.alert_level == "exceeded")
    budget_summary = DashboardBudgetSummary(
        total_limit=budgets_overview.total_limit,
        total_spent=budgets_overview.total_spent,
        total_remaining=budgets_overview.total_remaining,
        overall_percentage=budgets_overview.overall_percentage,
        on_track_count=on_track_count,
        warning_count=warning_count,
        exceeded_count=exceeded_count,
        budgets=budgets_overview.budgets,
        alerts=budgets_overview.alerts,
    )

    all_goals = list_savings_goals(db, user_id=user_id)
    visible_goals = [goal for goal in all_goals if goal.status != GoalStatus.CANCELLED]
    active_count = sum(1 for goal in visible_goals if goal.status == GoalStatus.ACTIVE)
    achieved_count = sum(1 for goal in visible_goals if goal.status == GoalStatus.ACHIEVED)
    total_saved = sum((goal.saved_amount for goal in visible_goals), Decimal("0.00"))
    total_target = sum((goal.target_amount for goal in visible_goals), Decimal("0.00"))
    overall_goal_pct = (
        min(100.0, _compute_share_percentage(total_saved, total_target))
        if total_target > Decimal("0")
        else 0.0
    )
    savings_goals_summary = DashboardSavingsGoalsSummary(
        active_count=active_count,
        achieved_count=achieved_count,
        total_saved=total_saved,
        total_target=total_target,
        overall_progress_pct=overall_goal_pct,
        goals=visible_goals,
    )

    recent_orm = list_transactions(
        db,
        user_id=user_id,
        start_date=month_start,
        end_date=month_last_day,
        limit=RECENT_TRANSACTIONS_LIMIT,
        offset=0,
    )
    recent_transactions = [TransactionResponse.model_validate(tx) for tx in recent_orm]

    return DashboardResponse(
        month=month_start,
        summary=summary,
        category_breakdown=category_breakdown,
        monthly_trends=monthly_trends,
        budget_summary=budget_summary,
        savings_goals=savings_goals_summary,
        recent_transactions=recent_transactions,
    )
