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
  "this_month" | "last_month" | "specific_month" | "last_30_days" | "this_year" | "all_time";

export type TransactionSortOption = "newest" | "oldest" | "highest" | "lowest";

export type CsvDuplicateReason = "existing_import" | "existing_transaction" | "duplicate_in_file";

export interface CsvImportPreviewRow {
  row_number: number;
  revolut_type: string;
  transaction_date: string | null;
  type: CategoryType | null;
  amount: string | null;
  fee: string;
  currency: string;
  description: string | null;
  suggested_category_id: number | null;
  suggested_category_name: string | null;
  external_reference_id: string | null;
  is_duplicate: boolean;
  duplicate_reason: CsvDuplicateReason | null;
  errors: string[];
}

export interface CsvImportPreviewResponse {
  filename: string;
  source_format: "revolut";
  currency: "RON";
  total_rows_read: number;
  valid_count: number;
  duplicate_count: number;
  error_count: number;
  skipped_non_ron_count: number;
  skipped_non_completed_count: number;
  rows: CsvImportPreviewRow[];
}

export interface CsvImportConfirmRow {
  category_id: number;
  amount: string;
  transaction_date: string;
  description?: string | null;
  external_reference_id?: string | null;
  allow_duplicate?: boolean;
}

export interface CsvImportConfirmRequest {
  rows: CsvImportConfirmRow[];
}

export interface CsvImportConfirmResponse {
  imported_count: number;
  skipped_duplicate_count: number;
  transactions: TransactionItem[];
}
