import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextValue } from "../context/authContext";
import type { AuthUser } from "../types/auth";
import type { CategoryItem, MonthlyBudgetsOverview } from "../types/budget";
import { getCurrentYearMonth, shiftYearMonth } from "../utils/budget";
import { BudgetsPage } from "./BudgetsPage";

const sampleUser: AuthUser = {
  id: 1,
  email: "maria@example.com",
  display_name: "Maria",
  role: "user",
  is_active: true,
  current_streak_days: 5,
  last_activity_date: null,
  created_at: "2026-11-26T12:00:00Z",
};

const sampleCategories: CategoryItem[] = [
  {
    id: 1,
    user_id: null,
    name: "Groceries",
    type: "expense",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
  {
    id: 2,
    user_id: null,
    name: "Entertainment",
    type: "expense",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
  {
    id: 3,
    user_id: null,
    name: "Coffee & Snacks",
    type: "expense",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
];

function renderBudgetsPage() {
  const authValue: AuthContextValue = {
    token: "test-jwt",
    user: sampleUser,
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn().mockResolvedValue(null),
  };

  return render(
    <MemoryRouter initialEntries={["/budgets"]}>
      <AuthContext.Provider value={authValue}>
        <BudgetsPage />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

describe("BudgetsPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders loading and empty state when no budgets are configured", async () => {
    const currentYm = getCurrentYearMonth();
    const emptyOverview: MonthlyBudgetsOverview = {
      month: `${currentYm}-01`,
      total_limit: "0.00",
      total_spent: "0.00",
      total_remaining: "0.00",
      overall_percentage: 0,
      budgets: [],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/api/v1/categories")) {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify(sampleCategories),
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(emptyOverview),
        };
      }),
    );

    renderBudgetsPage();

    expect(screen.getByRole("status", { name: "" })).toHaveTextContent(
      "Loading monthly budgets...",
    );

    expect(await screen.findByText("No category limits set yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Set Your First Budget" })).toBeInTheDocument();
  });

  it("renders overview, category status cards, and navigates across months with recurring limits", async () => {
    const currentYm = getCurrentYearMonth();
    const nextYm = shiftYearMonth(currentYm, 1);

    const currentOverview: MonthlyBudgetsOverview = {
      month: `${currentYm}-01`,
      total_limit: "1300.00",
      total_spent: "985.00",
      total_remaining: "315.00",
      overall_percentage: 75.8,
      budgets: [
        {
          id: 1,
          user_id: 1,
          category_id: 1,
          category_name: "Groceries",
          category_type: "expense",
          month: `${currentYm}-01`,
          limit_amount: "800.00",
          spent_amount: "650.00",
          remaining_amount: "150.00",
          percentage_used: 81.2,
          alert_level: "warning_80",
          created_at: "2026-11-01T00:00:00Z",
        },
        {
          id: 2,
          user_id: 1,
          category_id: 2,
          category_name: "Entertainment",
          category_type: "expense",
          month: `${currentYm}-01`,
          limit_amount: "300.00",
          spent_amount: "120.00",
          remaining_amount: "180.00",
          percentage_used: 40,
          alert_level: "under_80",
          created_at: "2026-11-01T00:00:00Z",
        },
        {
          id: 3,
          user_id: 1,
          category_id: 3,
          category_name: "Coffee & Snacks",
          category_type: "expense",
          month: `${currentYm}-01`,
          limit_amount: "200.00",
          spent_amount: "215.00",
          remaining_amount: "-15.00",
          percentage_used: 107.5,
          alert_level: "exceeded",
          created_at: "2026-11-01T00:00:00Z",
        },
      ],
    };

    const nextOverview: MonthlyBudgetsOverview = {
      month: `${nextYm}-01`,
      total_limit: "1300.00",
      total_spent: "0.00",
      total_remaining: "1300.00",
      overall_percentage: 0,
      budgets: currentOverview.budgets.map((item) => ({
        ...item,
        month: `${nextYm}-01`,
        spent_amount: "0.00",
        remaining_amount: item.limit_amount,
        percentage_used: 0,
        alert_level: "under_80",
      })),
    };

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/api/v1/categories")) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(sampleCategories),
        };
      }
      if (url.includes(`month=${nextYm}`)) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(nextOverview),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(currentOverview),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderBudgetsPage();

    expect(await screen.findByText("985 RON")).toBeInTheDocument();
    expect(screen.getByText("80% limit reached")).toBeInTheDocument();
    expect(screen.getByText("✓ On Track")).toBeInTheDocument();
    expect(screen.getByText("Limit Reached (+15 RON)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next month" }));

    expect(await screen.findByText("0 RON")).toBeInTheDocument();
    expect(screen.getAllByText("✓ On Track")).toHaveLength(3);
  });

  it("opens Set/Edit Budget Limit modal, saves a limit, and shows API errors on failure", async () => {
    const currentYm = getCurrentYearMonth();
    const overview: MonthlyBudgetsOverview = {
      month: `${currentYm}-01`,
      total_limit: "0.00",
      total_spent: "0.00",
      total_remaining: "0.00",
      overall_percentage: 0,
      budgets: [],
    };

    let shouldFail = true;
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/api/v1/categories")) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(sampleCategories),
        };
      }
      if (init?.method === "PUT") {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              id: 5,
              user_id: 1,
              category_id: 1,
              category_name: "Groceries",
              category_type: "expense",
              month: `${currentYm}-01`,
              limit_amount: "500.00",
              spent_amount: "0.00",
              remaining_amount: "500.00",
              percentage_used: 0,
              alert_level: "under_80",
              created_at: "2026-11-01T00:00:00Z",
            }),
        };
      }
      if (shouldFail) {
        return {
          ok: false,
          status: 500,
          text: async () => JSON.stringify({ detail: "Unable to load budgets." }),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(overview),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderBudgetsPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load budgets.");

    shouldFail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("No category limits set yet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+ Set Budget Limit" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Monthly Limit (RON)"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Budget" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
