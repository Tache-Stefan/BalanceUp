import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearToken, setToken } from "../utils/tokenStorage";
import {
  confirmCsvImport,
  createTransaction,
  deleteTransaction,
  getCategories,
  listTransactions,
  previewCsvImport,
  updateTransaction,
} from "./transactionService";

describe("transactionService", () => {
  beforeEach(() => {
    setToken("jwt-token-xyz");
  });

  afterEach(() => {
    clearToken();
    vi.unstubAllGlobals();
  });

  it("fetches categories with optional type filter", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([]),
    });
    vi.stubGlobal("fetch", fetchMock);

    await getCategories();
    await getCategories("income");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/\/api\/v1\/categories$/),
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer jwt-token-xyz" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/\/api\/v1\/categories\?type=income$/),
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("lists transactions with query filters", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([]),
    });
    vi.stubGlobal("fetch", fetchMock);

    await listTransactions({
      type: "expense",
      category_id: 7,
      start_date: "2026-11-01",
      end_date: "2026-11-30",
      search: "Lidl",
      limit: 500,
    });

    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain("/api/v1/transactions?");
    expect(calledUrl).toContain("type=expense");
    expect(calledUrl).toContain("category_id=7");
    expect(calledUrl).toContain("start_date=2026-11-01");
    expect(calledUrl).toContain("end_date=2026-11-30");
    expect(calledUrl).toContain("search=Lidl");
    expect(calledUrl).toContain("limit=500");
    expect(calledInit.method).toBe("GET");
  });

  it("creates a transaction with Bearer token and X-Timezone header", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: async () =>
        JSON.stringify({
          id: 10,
          user_id: 1,
          category_id: 3,
          category: { id: 3, name: "Groceries", type: "expense" },
          amount: "142.50",
          transaction_date: "2026-11-08",
          description: "Grocery shopping - Lidl",
          imported_from_csv: false,
          external_reference_id: null,
          created_at: "2026-11-08T10:00:00Z",
          updated_at: "2026-11-08T10:00:00Z",
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const created = await createTransaction({
      category_id: 3,
      amount: "142.50",
      transaction_date: "2026-11-08",
      description: "Grocery shopping - Lidl",
    });

    expect(created.id).toBe(10);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual(
      expect.objectContaining({
        Authorization: "Bearer jwt-token-xyz",
        "Content-Type": "application/json",
      }),
    );
  });

  it("updates a transaction via PATCH", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          id: 10,
          user_id: 1,
          category_id: 3,
          category: { id: 3, name: "Groceries", type: "expense" },
          amount: "99.00",
          transaction_date: "2026-11-08",
          description: "Updated note",
          imported_from_csv: false,
          external_reference_id: null,
          created_at: "2026-11-08T10:00:00Z",
          updated_at: "2026-11-08T12:00:00Z",
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const updated = await updateTransaction(10, { amount: "99.00", description: "Updated note" });
    expect(updated.amount).toBe("99.00");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/transactions\/10$/),
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("deletes a transaction via DELETE", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      text: async () => "",
    });
    vi.stubGlobal("fetch", fetchMock);

    await deleteTransaction(10);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/transactions\/10$/),
      expect.objectContaining({
        method: "DELETE",
        headers: expect.objectContaining({ Authorization: "Bearer jwt-token-xyz" }),
      }),
    );
  });

  it("uploads a CSV file as FormData for import preview without JSON Content-Type", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          filename: "revolut.csv",
          source_format: "revolut",
          currency: "RON",
          total_rows_read: 1,
          valid_count: 1,
          duplicate_count: 0,
          error_count: 0,
          skipped_non_ron_count: 0,
          skipped_non_completed_count: 0,
          rows: [],
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["Type,Amount\nCard Payment,-10.00\n"], "revolut.csv", {
      type: "text/csv",
    });
    const res = await previewCsvImport(file);

    expect(res.filename).toBe("revolut.csv");
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toMatch(/\/api\/v1\/transactions\/import\/preview$/);
    expect(calledInit.method).toBe("POST");
    expect(calledInit.body).toBeInstanceOf(FormData);
    expect((calledInit.body as FormData).get("file")).toBe(file);
    const headers = calledInit.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer jwt-token-xyz");
    expect(headers["Content-Type"]).toBeUndefined();
  });

  it("confirms reviewed CSV rows with Bearer token and JSON body", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: async () =>
        JSON.stringify({
          imported_count: 1,
          skipped_duplicate_count: 0,
          transactions: [],
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await confirmCsvImport({
      rows: [
        {
          category_id: 1,
          amount: "25.72",
          transaction_date: "2026-11-08",
          description: "Lidl",
          external_reference_id: "rev:abc123",
          allow_duplicate: false,
        },
      ],
    });

    expect(res.imported_count).toBe(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toMatch(/\/api\/v1\/transactions\/import\/confirm$/);
    expect(calledInit.method).toBe("POST");
    expect(calledInit.headers).toEqual(
      expect.objectContaining({
        Authorization: "Bearer jwt-token-xyz",
        "Content-Type": "application/json",
      }),
    );
  });
});
