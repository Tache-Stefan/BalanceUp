import type { BudgetConstructiveAlert, BudgetItem } from "./budget";
import type { TransactionItem } from "./transaction";

export type GoalStatus = "active" | "achieved" | "cancelled";

export interface SavingsGoalItem {
  id: number;
  user_id: number;
  name: string;
  target_amount: string;
  saved_amount: string;
  remaining_amount: string;
  progress_percentage: number;
  deadline: string | null;
  status: GoalStatus;
  created_at: string;
  updated_at: string;
}

export interface CreateSavingsGoalPayload {
  name: string;
  target_amount: string;
  saved_amount?: string;
  deadline?: string | null;
}

export interface UpdateSavingsGoalPayload {
  name?: string;
  target_amount?: string;
  saved_amount?: string;
  deadline?: string | null;
  status?: GoalStatus;
}

export interface ContributeSavingsGoalPayload {
  amount: string;
}

export interface DashboardSummary {
  total_income: string;
  total_spent: string;
  current_balance: string;
  savings_rate_pct: number;
  income_transaction_count: number;
  expense_category_count: number;
  top_income_categories: string[];
}

export interface CategorySpendingBreakdownItem {
  category_id: number;
  category_name: string;
  amount: string;
  percentage_share: number;
}

export interface MonthlyTrendPoint {
  month: string;
  month_key: string;
  total_income: string;
  total_spent: string;
  net_balance: string;
}

export interface DashboardBudgetSummary {
  total_limit: string;
  total_spent: string;
  total_remaining: string;
  overall_percentage: number;
  on_track_count: number;
  warning_count: number;
  exceeded_count: number;
  budgets: BudgetItem[];
  alerts: BudgetConstructiveAlert[];
}

export interface DashboardSavingsGoalsSummary {
  active_count: number;
  achieved_count: number;
  total_saved: string;
  total_target: string;
  overall_progress_pct: number;
  goals: SavingsGoalItem[];
}

export interface DashboardOverviewResponse {
  month: string;
  summary: DashboardSummary;
  category_breakdown: CategorySpendingBreakdownItem[];
  monthly_trends: MonthlyTrendPoint[];
  budget_summary: DashboardBudgetSummary;
  savings_goals: DashboardSavingsGoalsSummary;
  recent_transactions: TransactionItem[];
}
