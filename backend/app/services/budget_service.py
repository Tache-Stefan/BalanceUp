from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.enums import CategoryType
from app.models.finance import Category, MonthlyBudget, Transaction
from app.schemas.budget import (
    BudgetAlertLevel,
    BudgetConstructiveAlert,
    BudgetItemResponse,
    BudgetUpsertRequest,
    MonthlyBudgetsOverviewResponse,
    normalize_to_month_start,
)

RECURRING_BUDGET_MONTH = date(2000, 1, 1)


class CategoryNotFoundError(Exception):
    """Raised when a category does not exist or is not accessible to the user."""


class InactiveCategoryError(Exception):
    """Raised when attempting to assign a budget to an inactive category."""


class InvalidBudgetCategoryTypeError(Exception):
    """Raised when attempting to set a spending budget on an income category."""


class BudgetNotFoundError(Exception):
    """Raised when a monthly budget does not exist or does not belong to the user."""


class InvalidMonthFormatError(Exception):
    """Raised when a month query parameter cannot be parsed."""


def parse_month_param(month_str: str | None) -> date:
    """Parse an optional YYYY-MM or YYYY-MM-DD query parameter to the 1st of that month."""
    if month_str is None or not month_str.strip():
        today = datetime.now(UTC).date()
        return date(today.year, today.month, 1)
    try:
        return normalize_to_month_start(month_str)
    except ValueError as exc:
        raise InvalidMonthFormatError("Invalid month format. Expected YYYY-MM.") from exc


def _next_month_start(month_start: date) -> date:
    if month_start.month == 12:
        return date(month_start.year + 1, 1, 1)
    return date(month_start.year, month_start.month + 1, 1)


def _compute_alert_level(percentage_used: float, alert_threshold_pct: int = 80) -> BudgetAlertLevel:
    if percentage_used >= 100.0:
        return "exceeded"
    if percentage_used >= float(alert_threshold_pct):
        return "warning_80"
    return "under_80"


def _compute_percentage(spent: Decimal, limit_amount: Decimal) -> float:
    if limit_amount <= Decimal("0"):
        return 0.0
    return round(float((spent / limit_amount) * Decimal("100")), 1)


def _get_category_spending_map(
    db: Session,
    *,
    user_id: int,
    month_start: date,
) -> dict[int, Decimal]:
    month_end = _next_month_start(month_start)
    stmt = (
        select(Transaction.category_id, func.coalesce(func.sum(Transaction.amount), 0))
        .where(
            Transaction.user_id == user_id,
            Transaction.transaction_date >= month_start,
            Transaction.transaction_date < month_end,
        )
        .group_by(Transaction.category_id)
    )
    return {category_id: Decimal(total) for category_id, total in db.execute(stmt).all()}


def _format_ron(amount: Decimal) -> str:
    quantized = amount.quantize(Decimal("0.01"))
    if quantized == quantized.to_integral_value():
        return f"{int(quantized):,}"
    return f"{quantized:,.2f}"


def build_constructive_alert_text(
    *,
    category_name: str,
    alert_level: BudgetAlertLevel,
    percentage_used: float,
    limit_amount: Decimal,
    remaining_amount: Decimal,
    alert_threshold_pct: int = 80,
) -> tuple[str, str] | None:
    """Return a constructive (title, message) pair for >=threshold or >=100% budget consumption."""
    if alert_level == "under_80":
        return None

    if alert_level == "warning_80":
        title = (
            f"{category_name} reached {percentage_used:.1f}% of your monthly limit "
            f"(alert at {alert_threshold_pct}%)"
        )
        message = (
            f"You have {_format_ron(max(Decimal('0.00'), remaining_amount))} RON left in "
            f"{category_name} this month. Planning your next few purchases can help you stay "
            "comfortably on track."
        )
        return title, message

    if remaining_amount < Decimal("0.00"):
        over_amount = abs(remaining_amount)
        title = f"{category_name} exceeded your monthly limit ({percentage_used:.1f}%)"
        message = (
            f"You are {_format_ron(over_amount)} RON over your {_format_ron(limit_amount)} RON "
            f"{category_name} limit. Consider rebalancing from another category or adjusting "
            "next month's limit."
        )
        return title, message

    title = f"{category_name} reached 100% of your monthly limit"
    message = (
        f"You have reached your {_format_ron(limit_amount)} RON limit for {category_name}. "
        "Pausing non-essential spending here will help keep your monthly plan balanced."
    )
    return title, message


def build_constructive_alert(item: BudgetItemResponse) -> BudgetConstructiveAlert | None:
    """Build a structured constructive alert for a budget item at >=80% consumption."""
    if item.alert_level == "under_80":
        return None

    text = build_constructive_alert_text(
        category_name=item.category_name,
        alert_level=item.alert_level,
        percentage_used=item.percentage_used,
        limit_amount=item.limit_amount,
        remaining_amount=item.remaining_amount,
        alert_threshold_pct=item.alert_threshold_pct,
    )
    assert text is not None
    title, message = text
    return BudgetConstructiveAlert(
        budget_id=item.id,
        category_id=item.category_id,
        category_name=item.category_name,
        alert_level=item.alert_level,
        alert_threshold_pct=item.alert_threshold_pct,
        percentage_used=item.percentage_used,
        spent_amount=item.spent_amount,
        limit_amount=item.limit_amount,
        remaining_amount=item.remaining_amount,
        title=title,
        message=message,
    )


def build_budget_alerts(items: list[BudgetItemResponse]) -> list[BudgetConstructiveAlert]:
    """Return all active threshold/exceeded alerts sorted by severity and percentage descending."""
    alerts = [alert for item in items if (alert := build_constructive_alert(item)) is not None]
    alerts.sort(
        key=lambda alert: (
            0 if alert.alert_level == "exceeded" else 1,
            -alert.percentage_used,
            alert.category_name.lower(),
        )
    )
    return alerts


def _to_budget_item_response(
    budget: MonthlyBudget,
    spent_amount: Decimal,
    *,
    target_month: date,
) -> BudgetItemResponse:
    remaining_amount = budget.limit_amount - spent_amount
    percentage_used = _compute_percentage(spent_amount, budget.limit_amount)
    threshold_pct = int(budget.alert_threshold_pct or 80)
    alert_level = _compute_alert_level(percentage_used, threshold_pct)
    alert_text = build_constructive_alert_text(
        category_name=budget.category.name,
        alert_level=alert_level,
        percentage_used=percentage_used,
        limit_amount=budget.limit_amount,
        remaining_amount=remaining_amount,
        alert_threshold_pct=threshold_pct,
    )
    return BudgetItemResponse(
        id=budget.id,
        user_id=budget.user_id,
        category_id=budget.category_id,
        category_name=budget.category.name,
        category_type=budget.category.type,
        month=target_month,
        limit_amount=budget.limit_amount,
        alert_threshold_pct=threshold_pct,
        spent_amount=spent_amount,
        remaining_amount=remaining_amount,
        percentage_used=percentage_used,
        alert_level=alert_level,
        alert_message=alert_text[1] if alert_text is not None else None,
        created_at=budget.created_at,
    )


def _get_accessible_expense_category(db: Session, *, category_id: int, user_id: int) -> Category:
    stmt = select(Category).where(
        Category.id == category_id,
        or_(Category.user_id.is_(None), Category.user_id == user_id),
    )
    category = db.scalar(stmt)
    if category is None:
        raise CategoryNotFoundError("Category not found.")
    if not category.is_active:
        raise InactiveCategoryError("Selected category is inactive.")
    if category.type != CategoryType.EXPENSE:
        raise InvalidBudgetCategoryTypeError("Budgets can only be set for expense categories.")
    return category


def list_monthly_budgets(
    db: Session,
    *,
    user_id: int,
    month: date,
) -> MonthlyBudgetsOverviewResponse:
    """List a user's recurring category budgets with spending progress for the target month."""
    stmt = (
        select(MonthlyBudget)
        .join(MonthlyBudget.category)
        .options(joinedload(MonthlyBudget.category))
        .where(
            MonthlyBudget.user_id == user_id,
            MonthlyBudget.month == RECURRING_BUDGET_MONTH,
        )
        .order_by(func.lower(Category.name).asc(), MonthlyBudget.id.asc())
    )
    budgets = list(db.scalars(stmt).unique().all())
    spending_map = _get_category_spending_map(db, user_id=user_id, month_start=month)

    items: list[BudgetItemResponse] = []
    total_limit = Decimal("0.00")
    total_spent = Decimal("0.00")

    for budget in budgets:
        spent = spending_map.get(budget.category_id, Decimal("0.00"))
        total_limit += budget.limit_amount
        total_spent += spent
        items.append(_to_budget_item_response(budget, spent, target_month=month))

    total_remaining = total_limit - total_spent
    overall_percentage = _compute_percentage(total_spent, total_limit)
    alerts = build_budget_alerts(items)

    return MonthlyBudgetsOverviewResponse(
        month=month,
        total_limit=total_limit,
        total_spent=total_spent,
        total_remaining=total_remaining,
        overall_percentage=overall_percentage,
        budgets=items,
        alerts=alerts,
    )


def upsert_budget(
    db: Session,
    *,
    user_id: int,
    payload: BudgetUpsertRequest,
) -> BudgetItemResponse:
    """Create or update a recurring monthly budget limit for a user and expense category."""
    _get_accessible_expense_category(db, category_id=payload.category_id, user_id=user_id)
    target_month = payload.month or parse_month_param(None)

    stmt = (
        select(MonthlyBudget)
        .options(joinedload(MonthlyBudget.category))
        .where(
            MonthlyBudget.user_id == user_id,
            MonthlyBudget.category_id == payload.category_id,
            MonthlyBudget.month == RECURRING_BUDGET_MONTH,
        )
    )
    budget = db.scalar(stmt)
    if budget is None:
        budget = MonthlyBudget(
            user_id=user_id,
            category_id=payload.category_id,
            month=RECURRING_BUDGET_MONTH,
            limit_amount=payload.limit_amount,
            alert_threshold_pct=payload.alert_threshold_pct,
        )
        db.add(budget)
    else:
        budget.limit_amount = payload.limit_amount
        budget.alert_threshold_pct = payload.alert_threshold_pct

    # Remove any legacy month-specific rows for this category so the recurring limit is canonical.
    db.execute(
        delete(MonthlyBudget).where(
            MonthlyBudget.user_id == user_id,
            MonthlyBudget.category_id == payload.category_id,
            MonthlyBudget.month != RECURRING_BUDGET_MONTH,
        )
    )

    db.commit()

    refreshed = db.scalar(
        select(MonthlyBudget)
        .options(joinedload(MonthlyBudget.category))
        .where(MonthlyBudget.id == budget.id)
    )
    assert refreshed is not None
    spending_map = _get_category_spending_map(db, user_id=user_id, month_start=target_month)
    spent = spending_map.get(refreshed.category_id, Decimal("0.00"))
    return _to_budget_item_response(refreshed, spent, target_month=target_month)


def delete_budget(db: Session, *, user_id: int, budget_id: int) -> None:
    """Delete a recurring monthly budget owned by the user across all months."""
    stmt = select(MonthlyBudget).where(
        MonthlyBudget.id == budget_id,
        MonthlyBudget.user_id == user_id,
    )
    budget = db.scalar(stmt)
    if budget is None:
        raise BudgetNotFoundError("Budget not found.")

    db.execute(
        delete(MonthlyBudget).where(
            MonthlyBudget.user_id == user_id,
            MonthlyBudget.category_id == budget.category_id,
        )
    )
    db.commit()
