import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setToken } from "../utils/tokenStorage";
import {
  deleteBudget,
  getExpenseCategories,
  getMonthlyBudgets,
  upsertBudget,
} from "./budgetService";

describe("budgetService", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setToken("jwt-budget-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches monthly budgets overview with optional month query param", async () => {
    const mockOverview = {
      month: "2026-11-01",
      total_limit: "800.00",
      total_spent: "650.00",
      total_remaining: "150.00",
      overall_percentage: 81.2,
      budgets: [],
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(mockOverview),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await getMonthlyBudgets("2026-11");

    expect(result).toEqual(mockOverview);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/budgets?month=2026-11",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer jwt-budget-token",
        }),
      }),
    );
  });

  it("upserts a recurring category budget limit via PUT /api/v1/budgets", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: 7, category_id: 2, limit_amount: "800.00" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await upsertBudget({ category_id: 2, month: "2026-11", limit_amount: "800.00" });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/budgets",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ category_id: 2, month: "2026-11", limit_amount: "800.00" }),
      }),
    );
  });

  it("deletes a budget limit via DELETE /api/v1/budgets/:id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      text: async () => "",
    });
    vi.stubGlobal("fetch", fetchMock);

    await deleteBudget(7);

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/budgets/7",
      expect.objectContaining({
        method: "DELETE",
      }),
    );
  });

  it("fetches active expense categories", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([]),
    });
    vi.stubGlobal("fetch", fetchMock);

    await getExpenseCategories();

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/categories?type=expense",
      expect.objectContaining({
        method: "GET",
      }),
    );
  });
});
