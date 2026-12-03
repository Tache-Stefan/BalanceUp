from datetime import date
from decimal import Decimal

from pydantic import BaseModel, Field

from app.schemas.budget import BudgetConstructiveAlert, BudgetItemResponse
from app.schemas.savings_goal import SavingsGoalResponse
from app.schemas.transaction import TransactionResponse


class DashboardSummary(BaseModel):
    """Monthly KPI summary for the central dashboard."""

    total_income: Decimal
    total_spent: Decimal
    current_balance: Decimal
    savings_rate_pct: float
    income_transaction_count: int
    expense_category_count: int
    top_income_categories: list[str] = Field(default_factory=list)


class CategorySpendingBreakdownItem(BaseModel):
    """Per-category expense aggregation for the spending pie/donut chart."""

    category_id: int
    category_name: str
    amount: Decimal
    percentage_share: float


class MonthlyTrendPoint(BaseModel):
    """Monthly income vs. expense datapoint for the 6-month trend bar chart."""

    month: date
    month_key: str
    total_income: Decimal
    total_spent: Decimal
    net_balance: Decimal


class DashboardBudgetSummary(BaseModel):
    """Budget progress overview and active >=80% constructive alerts."""

    total_limit: Decimal
    total_spent: Decimal
    total_remaining: Decimal
    overall_percentage: float
    on_track_count: int
    warning_count: int
    exceeded_count: int
    budgets: list[BudgetItemResponse] = Field(default_factory=list)
    alerts: list[BudgetConstructiveAlert] = Field(default_factory=list)


class DashboardSavingsGoalsSummary(BaseModel):
    """Summary of active and achieved user savings goals."""

    active_count: int
    achieved_count: int
    total_saved: Decimal
    total_target: Decimal
    overall_progress_pct: float
    goals: list[SavingsGoalResponse] = Field(default_factory=list)


class DashboardResponse(BaseModel):
    """Single aggregated payload for the central dashboard screen."""

    month: date
    summary: DashboardSummary
    category_breakdown: list[CategorySpendingBreakdownItem] = Field(default_factory=list)
    monthly_trends: list[MonthlyTrendPoint] = Field(default_factory=list)
    budget_summary: DashboardBudgetSummary
    savings_goals: DashboardSavingsGoalsSummary
    recent_transactions: list[TransactionResponse] = Field(default_factory=list)
