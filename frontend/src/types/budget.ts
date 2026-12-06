export type CategoryType = "income" | "expense";

export interface CategoryItem {
  id: number;
  user_id: number | null;
  name: string;
  type: CategoryType;
  is_active: boolean;
  created_at: string;
}

export type BudgetAlertLevel = "under_80" | "warning_80" | "exceeded";
export type ActiveBudgetAlertLevel = "warning_80" | "exceeded";

export interface BudgetConstructiveAlert {
  budget_id: number;
  category_id: number;
  category_name: string;
  alert_level: ActiveBudgetAlertLevel;
  alert_threshold_pct?: number;
  percentage_used: number;
  spent_amount: string;
  limit_amount: string;
  remaining_amount: string;
  title: string;
  message: string;
}

export interface BudgetItem {
  id: number;
  user_id: number;
  category_id: number;
  category_name: string;
  category_type: CategoryType;
  month: string;
  limit_amount: string;
  alert_threshold_pct?: number;
  spent_amount: string;
  remaining_amount: string;
  percentage_used: number;
  alert_level: BudgetAlertLevel;
  alert_message?: string | null;
  created_at: string;
}

export interface MonthlyBudgetsOverview {
  month: string;
  total_limit: string;
  total_spent: string;
  total_remaining: string;
  overall_percentage: number;
  budgets: BudgetItem[];
  alerts?: BudgetConstructiveAlert[];
}

export interface UpsertBudgetPayload {
  category_id: number;
  limit_amount: string;
  alert_threshold_pct?: number;
  month?: string;
}
