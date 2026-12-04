import type {
  CategoryItem,
  CategoryType,
  CreateTransactionPayload,
  CsvImportConfirmRequest,
  CsvImportConfirmResponse,
  CsvImportPreviewResponse,
  TransactionItem,
  TransactionListParams,
  UpdateTransactionPayload,
} from "../types/transaction";
import { getBrowserTimezone } from "../utils/transaction";
import { apiRequest } from "./api";

const TRANSACTIONS_PREFIX = "/api/v1/transactions";
const CATEGORIES_PREFIX = "/api/v1/categories";

function buildTimezoneHeaders(): Record<string, string> {
  const timezone = getBrowserTimezone();
  return timezone ? { "X-Timezone": timezone } : {};
}

export function getCategories(type?: CategoryType): Promise<CategoryItem[]> {
  const query = type ? `?type=${encodeURIComponent(type)}` : "";
  return apiRequest<CategoryItem[]>(`${CATEGORIES_PREFIX}${query}`, {
    method: "GET",
    auth: true,
  });
}

export function listTransactions(params: TransactionListParams = {}): Promise<TransactionItem[]> {
  const searchParams = new URLSearchParams();

  if (params.category_id !== undefined) {
    searchParams.set("category_id", String(params.category_id));
  }
  if (params.type !== undefined) {
    searchParams.set("type", params.type);
  }
  if (params.start_date) {
    searchParams.set("start_date", params.start_date);
  }
  if (params.end_date) {
    searchParams.set("end_date", params.end_date);
  }
  if (params.search && params.search.trim()) {
    searchParams.set("search", params.search.trim());
  }
  if (params.limit !== undefined) {
    searchParams.set("limit", String(params.limit));
  }
  if (params.offset !== undefined) {
    searchParams.set("offset", String(params.offset));
  }

  const query = searchParams.toString();
  return apiRequest<TransactionItem[]>(`${TRANSACTIONS_PREFIX}${query ? `?${query}` : ""}`, {
    method: "GET",
    auth: true,
  });
}

export function createTransaction(payload: CreateTransactionPayload): Promise<TransactionItem> {
  return apiRequest<TransactionItem>(TRANSACTIONS_PREFIX, {
    method: "POST",
    auth: true,
    headers: buildTimezoneHeaders(),
    body: payload,
  });
}

export function updateTransaction(
  transactionId: number,
  payload: UpdateTransactionPayload,
): Promise<TransactionItem> {
  return apiRequest<TransactionItem>(`${TRANSACTIONS_PREFIX}/${transactionId}`, {
    method: "PATCH",
    auth: true,
    headers: buildTimezoneHeaders(),
    body: payload,
  });
}

export function deleteTransaction(transactionId: number): Promise<void> {
  return apiRequest<void>(`${TRANSACTIONS_PREFIX}/${transactionId}`, {
    method: "DELETE",
    auth: true,
  });
}

export function previewCsvImport(file: File): Promise<CsvImportPreviewResponse> {
  const formData = new FormData();
  formData.append("file", file);

  return apiRequest<CsvImportPreviewResponse>(`${TRANSACTIONS_PREFIX}/import/preview`, {
    method: "POST",
    auth: true,
    body: formData,
  });
}

export function confirmCsvImport(
  payload: CsvImportConfirmRequest,
): Promise<CsvImportConfirmResponse> {
  return apiRequest<CsvImportConfirmResponse>(`${TRANSACTIONS_PREFIX}/import/confirm`, {
    method: "POST",
    auth: true,
    headers: buildTimezoneHeaders(),
    body: payload,
  });
}
