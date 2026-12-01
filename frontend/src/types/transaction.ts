import type { CategoryItem, CategoryType } from "./budget";

export type { CategoryItem, CategoryType };

export interface TransactionCategorySummary {
  id: number;
  name: string;
  type: CategoryType;
}

export interface TransactionItem {
  id: number;
  user_id: number;
  category_id: number;
  category: TransactionCategorySummary;
  amount: string;
  transaction_date: string;
  description: string | null;
  imported_from_csv: boolean;
  external_reference_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateTransactionPayload {
  category_id: number;
  amount: string;
  transaction_date: string;
  description?: string | null;
}

export interface UpdateTransactionPayload {
  category_id?: number;
  amount?: string;
  transaction_date?: string;
  description?: string | null;
}

export interface TransactionListParams {
  category_id?: number;
  type?: CategoryType;
  start_date?: string;
  end_date?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export type DateRangePreset =
  "this_month" | "last_month" | "last_30_days" | "this_year" | "all_time";

export type TransactionSortOption = "newest" | "oldest" | "highest" | "lowest";
