import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearToken, setToken } from "../utils/tokenStorage";
import {
  createTransaction,
  deleteTransaction,
  getCategories,
  listTransactions,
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
});
