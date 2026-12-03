import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextValue } from "../context/authContext";
import { AuthProvider } from "../context/AuthProvider";
import { useAuth } from "../hooks/useAuth";
import type { AuthUser } from "../types/auth";
import type { DashboardOverviewResponse } from "../types/dashboard";
import { getLocalIsoDate } from "../utils/streak";
import { TOKEN_STORAGE_KEY } from "../utils/tokenStorage";
import { HomePage } from "./HomePage";

function buildUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 1,
    email: "maria@example.com",
    display_name: "Maria",
    role: "user",
    is_active: true,
    current_streak_days: 0,
    last_activity_date: null,
    created_at: "2026-11-26T12:00:00Z",
    ...overrides,
  };
}

function buildDashboardResponse(
  overrides: Partial<DashboardOverviewResponse> = {},
): DashboardOverviewResponse {
  return {
    month: "2026-11-01",
    summary: {
      total_income: "2800.00",
      total_spent: "1950.00",
      current_balance: "850.00",
      savings_rate_pct: 30.4,
      income_transaction_count: 2,
      expense_category_count: 2,
      top_income_categories: ["Salary", "Scholarship"],
    },
    category_breakdown: [
      { category_id: 3, category_name: "Groceries", amount: "450.00", percentage_share: 52.9 },
      { category_id: 4, category_name: "Housing & Rent", amount: "400.00", percentage_share: 47.1 },
    ],
    monthly_trends: [
      {
        month: "2026-10-01",
        month_key: "2026-10",
        total_income: "2400.00",
        total_spent: "1500.00",
        net_balance: "900.00",
      },
      {
        month: "2026-11-01",
        month_key: "2026-11",
        total_income: "2800.00",
        total_spent: "1950.00",
        net_balance: "850.00",
      },
    ],
    budget_summary: {
      total_limit: "950.00",
      total_spent: "850.00",
      total_remaining: "100.00",
      overall_percentage: 89.5,
      on_track_count: 1,
      warning_count: 1,
      exceeded_count: 0,
      budgets: [
        {
          id: 1,
          user_id: 1,
          category_id: 3,
          category_name: "Groceries",
          category_type: "expense",
          month: "2026-11-01",
          limit_amount: "500.00",
          spent_amount: "450.00",
          remaining_amount: "50.00",
          percentage_used: 90.0,
          alert_level: "warning_80",
          alert_message: "You have 50 RON left in Groceries this month.",
          created_at: "2026-11-01T00:00:00Z",
        },
        {
          id: 2,
          user_id: 1,
          category_id: 4,
          category_name: "Housing & Rent",
          category_type: "expense",
          month: "2026-11-01",
          limit_amount: "450.00",
          spent_amount: "400.00",
          remaining_amount: "50.00",
          percentage_used: 88.9,
          alert_level: "under_80",
          alert_message: null,
          created_at: "2026-11-01T00:00:00Z",
        },
      ],
      alerts: [
        {
          budget_id: 1,
          category_id: 3,
          category_name: "Groceries",
          alert_level: "warning_80",
          percentage_used: 90.0,
          spent_amount: "450.00",
          limit_amount: "500.00",
          remaining_amount: "50.00",
          title: "Groceries reached 90.0% of your monthly limit",
          message: "You have 50 RON left in Groceries this month.",
        },
      ],
    },
    savings_goals: {
      active_count: 1,
      achieved_count: 0,
      total_saved: "400.00",
      total_target: "1000.00",
      overall_progress_pct: 40.0,
      goals: [
        {
          id: 10,
          user_id: 1,
          name: "Emergency Fund",
          target_amount: "1000.00",
          saved_amount: "400.00",
          remaining_amount: "600.00",
          progress_percentage: 40.0,
          deadline: "2027-06-01",
          status: "active",
          created_at: "2026-11-01T00:00:00Z",
          updated_at: "2026-11-01T00:00:00Z",
        },
      ],
    },
    recent_transactions: [
      {
        id: 101,
        user_id: 1,
        category_id: 3,
        category: { id: 3, name: "Groceries", type: "expense" },
        amount: "120.00",
        transaction_date: "2026-11-22",
        description: "Carrefour",
        imported_from_csv: false,
        external_reference_id: null,
        created_at: "2026-11-22T10:00:00Z",
        updated_at: "2026-11-22T10:00:00Z",
      },
      {
        id: 102,
        user_id: 1,
        category_id: 1,
        category: { id: 1, name: "Scholarship", type: "income" },
        amount: "1200.00",
        transaction_date: "2026-11-20",
        description: "University Scholarship",
        imported_from_csv: false,
        external_reference_id: null,
        created_at: "2026-11-20T10:00:00Z",
        updated_at: "2026-11-20T10:00:00Z",
      },
    ],
    ...overrides,
  };
}

function renderHomeWithAuth(overrides: Partial<AuthContextValue> = {}) {
  const value: AuthContextValue = {
    token: "test-jwt",
    user: buildUser(),
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn().mockResolvedValue(null),
    ...overrides,
  };

  return {
    value,
    ...render(
      <MemoryRouter>
        <AuthContext.Provider value={value}>
          <HomePage />
        </AuthContext.Provider>
      </MemoryRouter>,
    ),
  };
}

function mockDashboardFetch(dashboard: DashboardOverviewResponse = buildDashboardResponse()) {
  const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.includes("/api/v1/dashboard")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(dashboard),
      };
    }
    if (url.includes("/api/v1/categories")) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify([
            {
              id: 3,
              user_id: null,
              name: "Groceries",
              type: "expense",
              is_active: true,
              created_at: "2026-11-01T00:00:00Z",
            },
          ]),
      };
    }
    if (url.includes("/api/v1/savings-goals") && init?.method === "POST") {
      return {
        ok: true,
        status: 201,
        text: async () => JSON.stringify(dashboard.savings_goals.goals[0]),
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({}),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("HomePage", () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("renders sidebar profile, 5-Day Streak, KPI cards, charts, 80% alerts, savings goals, and recent transactions", async () => {
    mockDashboardFetch();
    const today = getLocalIsoDate();

    const { value } = renderHomeWithAuth({
      user: buildUser({
        display_name: "Maria",
        current_streak_days: 5,
        last_activity_date: today,
      }),
    });

    expect(screen.getByRole("heading", { name: "BalanceUp" })).toBeInTheDocument();
    expect(screen.getByText("Maria")).toBeInTheDocument();
    expect(screen.getByText("Student / User")).toBeInTheDocument();
    expect(screen.getByText("5-Day Streak")).toBeInTheDocument();
    expect(screen.getByTitle("Today's activity is logged. Your streak is safe!")).toHaveAttribute(
      "data-status",
      "logged",
    );

    expect(await screen.findByText("2,800 RON")).toBeInTheDocument();
    expect(screen.getByText("850 RON")).toBeInTheDocument();
    expect(screen.getByText("30% of this month's income")).toBeInTheDocument();
    expect(screen.getByText("Budget & Spending Analytics")).toBeInTheDocument();
    expect(screen.getByText("Groceries reached 90.0% of your monthly limit")).toBeInTheDocument();
    expect(screen.getByText("Emergency Fund")).toBeInTheDocument();
    expect(screen.getByText("Carrefour")).toBeInTheDocument();
    expect(screen.getByText("+1,200 RON")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(value.logout).toHaveBeenCalledTimes(1);
  });

  it("allows creating a savings goal and reloading the dashboard", async () => {
    const fetchMock = mockDashboardFetch();
    renderHomeWithAuth();

    expect(await screen.findByText("Emergency Fund")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+ New Goal" }));
    fireEvent.change(screen.getByLabelText("Goal Name"), { target: { value: "Summer Trip" } });
    fireEvent.change(screen.getByLabelText("Target Amount (RON)"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Goal" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "http://localhost:8000/api/v1/savings-goals",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            name: "Summer Trip",
            target_amount: "1500.00",
            saved_amount: "0.00",
            deadline: null,
          }),
        }),
      );
    });
  });

  it("renders 0-Day Streak for a new user with no activity yet", async () => {
    mockDashboardFetch();

    renderHomeWithAuth({
      user: buildUser({
        current_streak_days: 0,
        last_activity_date: null,
      }),
    });

    expect(screen.getByText("0-Day Streak")).toBeInTheDocument();
    expect(
      screen.getByTitle("Log a transaction today to start your daily streak."),
    ).toHaveAttribute("data-status", "inactive");

    expect(await screen.findByText("2,800 RON")).toBeInTheDocument();
  });

  it("renders a loading streak skeleton while auth session is loading", async () => {
    mockDashboardFetch();

    renderHomeWithAuth({
      user: null,
      isLoading: true,
    });

    expect(screen.getByRole("status", { name: "Loading streak" })).toBeInTheDocument();
    expect(await screen.findByText("2,800 RON")).toBeInTheDocument();
  });

  it("updates the displayed streak when refreshUser fetches updated /auth/me data", async () => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, "active-jwt");
    const today = getLocalIsoDate();
    const dashboardPayload = buildDashboardResponse();

    let meCallCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith("/api/v1/auth/me")) {
          meCallCount += 1;
          const user =
            meCallCount === 1
              ? buildUser({ current_streak_days: 0, last_activity_date: null })
              : buildUser({ current_streak_days: 1, last_activity_date: today });
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify(user),
          };
        }
        if (url.includes("/api/v1/dashboard")) {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify(dashboardPayload),
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify([]),
        };
      }),
    );

    function RefreshTrigger() {
      const { refreshUser } = useAuth();
      return (
        <button type="button" onClick={() => void refreshUser()}>
          Refresh streak
        </button>
      );
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <HomePage />
          <RefreshTrigger />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("0-Day Streak")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Refresh streak" }));

    expect(await screen.findByText("1-Day Streak")).toBeInTheDocument();
  });
});
