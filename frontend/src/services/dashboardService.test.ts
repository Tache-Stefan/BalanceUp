import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearToken, setToken } from "../utils/tokenStorage";
import { getDashboardOverview } from "./dashboardService";

describe("dashboardService", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setToken("jwt-dashboard-token");
  });

  afterEach(() => {
    clearToken();
    vi.unstubAllGlobals();
  });

  it("fetches GET /api/v1/dashboard with optional month query param and auth header", async () => {
    const mockResponse = {
      month: "2026-11-01",
      summary: {
        total_income: "2800.00",
        total_spent: "1950.00",
        current_balance: "850.00",
        savings_rate_pct: 30.4,
        income_transaction_count: 2,
        expense_category_count: 6,
        top_income_categories: ["Salary", "Scholarship"],
      },
      category_breakdown: [],
      monthly_trends: [],
      budget_summary: {
        total_limit: "2150.00",
        total_spent: "1950.00",
        total_remaining: "200.00",
        overall_percentage: 90.7,
        on_track_count: 5,
        warning_count: 0,
        exceeded_count: 1,
        budgets: [],
        alerts: [],
      },
      savings_goals: {
        active_count: 1,
        achieved_count: 0,
        total_saved: "400.00",
        total_target: "1000.00",
        overall_progress_pct: 40,
        goals: [],
      },
      recent_transactions: [],
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(mockResponse),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await getDashboardOverview("2026-11");

    expect(result).toEqual(mockResponse);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/dashboard?month=2026-11",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer jwt-dashboard-token",
        }),
      }),
    );
  });

  it("calls GET /api/v1/dashboard without query string when month is omitted", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ month: "2026-12-01" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await getDashboardOverview();

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/dashboard",
      expect.objectContaining({
        method: "GET",
      }),
    );
  });
});
