import type {
  BudgetItem,
  CategoryItem,
  MonthlyBudgetsOverview,
  UpsertBudgetPayload,
} from "../types/budget";
import { apiRequest } from "./api";

const BUDGETS_PREFIX = "/api/v1/budgets";
const CATEGORIES_PREFIX = "/api/v1/categories";

export function getMonthlyBudgets(month?: string): Promise<MonthlyBudgetsOverview> {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return apiRequest<MonthlyBudgetsOverview>(`${BUDGETS_PREFIX}${query}`, {
    method: "GET",
    auth: true,
  });
}

export function upsertBudget(payload: UpsertBudgetPayload): Promise<BudgetItem> {
  return apiRequest<BudgetItem>(BUDGETS_PREFIX, {
    method: "PUT",
    auth: true,
    body: payload,
  });
}

export function deleteBudget(budgetId: number): Promise<void> {
  return apiRequest<void>(`${BUDGETS_PREFIX}/${budgetId}`, {
    method: "DELETE",
    auth: true,
  });
}

export function getExpenseCategories(): Promise<CategoryItem[]> {
  return apiRequest<CategoryItem[]>(`${CATEGORIES_PREFIX}?type=expense`, {
    method: "GET",
    auth: true,
  });
}
