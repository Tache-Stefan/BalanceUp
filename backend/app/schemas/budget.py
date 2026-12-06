import re
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import CategoryType

BudgetAlertLevel = Literal["under_80", "warning_80", "exceeded"]
ActiveBudgetAlertLevel = Literal["warning_80", "exceeded"]

_YEAR_MONTH_RE = re.compile(r"^(\d{4})-(\d{2})$")


def normalize_to_month_start(value: object) -> date:
    """Normalize a YYYY-MM string, YYYY-MM-DD string, or date to the first day of its month."""
    if isinstance(value, datetime):
        return date(value.year, value.month, 1)
    if isinstance(value, date):
        return date(value.year, value.month, 1)
    if isinstance(value, str):
        stripped = value.strip()
        match = _YEAR_MONTH_RE.match(stripped)
        if match:
            year, month = int(match.group(1)), int(match.group(2))
            return date(year, month, 1)
        parsed = date.fromisoformat(stripped)
        return date(parsed.year, parsed.month, 1)
    raise ValueError("Month must be a valid YYYY-MM or YYYY-MM-DD date.")


class BudgetUpsertRequest(BaseModel):
    """Payload for creating or updating a recurring monthly spending limit for a category."""

    category_id: int = Field(..., gt=0)
    month: date | None = None
    limit_amount: Decimal = Field(..., gt=Decimal("0"), max_digits=12, decimal_places=2)
    alert_threshold_pct: int = Field(default=80, ge=10, le=100)

    @field_validator("alert_threshold_pct")
    @classmethod
    def validate_alert_threshold_step(cls, value: int) -> int:
        if value % 10 != 0:
            raise ValueError("Alert threshold must be a multiple of 10 between 10% and 100%.")
        return value

    @field_validator("month", mode="before")
    @classmethod
    def validate_month(cls, value: object) -> date | None:
        if value is None:
            return None
        return normalize_to_month_start(value)


class BudgetItemResponse(BaseModel):
    """Monthly category budget limit paired with computed spending progress."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    category_id: int
    category_name: str
    category_type: CategoryType
    month: date
    limit_amount: Decimal
    alert_threshold_pct: int = 80
    spent_amount: Decimal
    remaining_amount: Decimal
    percentage_used: float
    alert_level: BudgetAlertLevel
    alert_message: str | None = None
    created_at: datetime


class BudgetConstructiveAlert(BaseModel):
    """Structured constructive warning emitted at the alert threshold or 100%+."""

    budget_id: int
    category_id: int
    category_name: str
    alert_level: ActiveBudgetAlertLevel
    alert_threshold_pct: int = 80
    percentage_used: float
    spent_amount: Decimal
    limit_amount: Decimal
    remaining_amount: Decimal
    title: str
    message: str


class MonthlyBudgetsOverviewResponse(BaseModel):
    """Aggregated monthly budget summary and per-category limit items."""

    month: date
    total_limit: Decimal
    total_spent: Decimal
    total_remaining: Decimal
    overall_percentage: float
    budgets: list[BudgetItemResponse]
    alerts: list[BudgetConstructiveAlert] = Field(default_factory=list)
