import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { BudgetConstructiveAlert } from "../../types/budget";
import type { DashboardBudgetSummary } from "../../types/dashboard";
import { BudgetAlertsBanner, BudgetAlertsBell } from "./BudgetAlertsBanner";
import { BudgetProgressCard } from "./BudgetProgressCard";

const SAMPLE_ALERTS: BudgetConstructiveAlert[] = [
  {
    budget_id: 2,
    category_id: 5,
    category_name: "Utilities",
    alert_level: "exceeded",
    percentage_used: 100.0,
    spent_amount: "350.00",
    limit_amount: "350.00",
    remaining_amount: "0.00",
    title: "Utilities reached 100% of your monthly limit",
    message: "You have reached your 350 RON limit for Utilities.",
  },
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
];

const SAMPLE_SUMMARY: DashboardBudgetSummary = {
  total_limit: "1350.00",
  total_spent: "1000.00",
  total_remaining: "350.00",
  overall_percentage: 74.1,
  on_track_count: 1,
  warning_count: 1,
  exceeded_count: 1,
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
      category_id: 5,
      category_name: "Utilities",
      category_type: "expense",
      month: "2026-11-01",
      limit_amount: "350.00",
      spent_amount: "350.00",
      remaining_amount: "0.00",
      percentage_used: 100.0,
      alert_level: "exceeded",
      alert_message: "You have reached your 350 RON limit for Utilities.",
      created_at: "2026-11-01T00:00:00Z",
    },
    {
      id: 3,
      user_id: 1,
      category_id: 4,
      category_name: "Entertainment",
      category_type: "expense",
      month: "2026-11-01",
      limit_amount: "500.00",
      spent_amount: "200.00",
      remaining_amount: "300.00",
      percentage_used: 40.0,
      alert_level: "under_80",
      alert_message: null,
      created_at: "2026-11-01T00:00:00Z",
    },
  ],
  alerts: SAMPLE_ALERTS,
};

describe("BudgetProgressCard & BudgetAlerts", () => {
  it("renders budget progress bars, status pill, and 80% / exceeded badges", () => {
    render(
      <MemoryRouter>
        <BudgetProgressCard budgetSummary={SAMPLE_SUMMARY} />
      </MemoryRouter>,
    );

    expect(screen.getByText("Budget progress")).toBeInTheDocument();
    expect(screen.getByText("1 of 3 on track · 1 at limit · 1 near 80%")).toBeInTheDocument();
    expect(screen.getByText("80% warning")).toBeInTheDocument();
    expect(screen.getByText("Limit reached")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Groceries budget usage" })).toHaveAttribute(
      "aria-valuenow",
      "90",
    );
  });

  it("uses shared category colors for on-track budgets while keeping alert color overrides", () => {
    const sharedColorMap = {
      3: "#28543d", // Groceries (warning_80 -> overridden to amber)
      4: "#bfa98f", // Entertainment (under_80 -> uses shared sand color)
      5: "#6e8b7a", // Utilities (exceeded -> overridden to orange/red)
    };

    render(
      <MemoryRouter>
        <BudgetProgressCard budgetSummary={SAMPLE_SUMMARY} categoryColorMap={sharedColorMap} />
      </MemoryRouter>,
    );

    const entertainmentFill = screen
      .getByRole("progressbar", { name: "Entertainment budget usage" })
      .querySelector(".budget-progress-row__fill");
    const groceriesFill = screen
      .getByRole("progressbar", { name: "Groceries budget usage" })
      .querySelector(".budget-progress-row__fill");
    const utilitiesFill = screen
      .getByRole("progressbar", { name: "Utilities budget usage" })
      .querySelector(".budget-progress-row__fill");

    expect(entertainmentFill).toHaveStyle({ backgroundColor: "#bfa98f" });
    expect(groceriesFill).toHaveStyle({ backgroundColor: "#d97706" });
    expect(utilitiesFill).toHaveStyle({ backgroundColor: "#ef6436" });
  });

  it("renders constructive alert banner and allows dismissing it", () => {
    render(
      <MemoryRouter>
        <BudgetAlertsBanner alerts={SAMPLE_ALERTS} />
      </MemoryRouter>,
    );

    expect(screen.getByText("2 budget alerts need your attention")).toBeInTheDocument();
    expect(screen.getByText("Utilities reached 100% of your monthly limit")).toBeInTheDocument();
    expect(screen.getByText("You have 50 RON left in Groceries this month.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss budget alerts" }));
    expect(screen.queryByText("2 budget alerts need your attention")).not.toBeInTheDocument();
  });

  it("opens notification bell popover showing active alerts", () => {
    render(
      <MemoryRouter>
        <BudgetAlertsBell alerts={SAMPLE_ALERTS} />
      </MemoryRouter>,
    );

    const bellBtn = screen.getByRole("button", { name: "Budget alerts (2 active)" });
    fireEvent.click(bellBtn);

    expect(screen.getByRole("dialog", { name: "Budget alert notifications" })).toBeInTheDocument();
    expect(screen.getByText("Groceries reached 90.0% of your monthly limit")).toBeInTheDocument();
  });

  it("displays custom alert threshold percentage badges when configured", () => {
    const customSummary: DashboardBudgetSummary = {
      ...SAMPLE_SUMMARY,
      budgets: [
        {
          ...SAMPLE_SUMMARY.budgets[0],
          alert_threshold_pct: 70,
          percentage_used: 75,
        },
      ],
      alerts: [
        {
          ...SAMPLE_ALERTS[1],
          alert_threshold_pct: 70,
          percentage_used: 75,
          title: "Groceries reached 75.0% of your monthly limit (alert at 70%)",
        },
      ],
    };

    render(
      <MemoryRouter>
        <BudgetProgressCard budgetSummary={customSummary} />
        <BudgetAlertsBanner alerts={customSummary.alerts} />
      </MemoryRouter>,
    );

    expect(screen.getByText("70% warning")).toBeInTheDocument();
    expect(screen.getByText("70%+")).toBeInTheDocument();
  });
});
