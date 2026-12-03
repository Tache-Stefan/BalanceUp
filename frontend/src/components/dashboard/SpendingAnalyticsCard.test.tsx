import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { CategorySpendingBreakdownItem, MonthlyTrendPoint } from "../../types/dashboard";
import { SpendingAnalyticsCard } from "./SpendingAnalyticsCard";

const SAMPLE_BREAKDOWN: CategorySpendingBreakdownItem[] = [
  { category_id: 1, category_name: "Groceries", amount: "450.00", percentage_share: 52.9 },
  { category_id: 2, category_name: "Housing & Rent", amount: "400.00", percentage_share: 47.1 },
];

const SAMPLE_TRENDS: MonthlyTrendPoint[] = [
  {
    month: "2026-09-01",
    month_key: "2026-09",
    total_income: "2200.00",
    total_spent: "1400.00",
    net_balance: "800.00",
  },
  {
    month: "2026-10-01",
    month_key: "2026-10",
    total_income: "2500.00",
    total_spent: "1600.00",
    net_balance: "900.00",
  },
  {
    month: "2026-11-01",
    month_key: "2026-11",
    total_income: "2800.00",
    total_spent: "1950.00",
    net_balance: "850.00",
  },
];

describe("SpendingAnalyticsCard", () => {
  it("renders donut breakdown chart and highlights category details on interaction", () => {
    render(
      <SpendingAnalyticsCard
        totalSpent="850.00"
        categoryBreakdown={SAMPLE_BREAKDOWN}
        monthlyTrends={SAMPLE_TRENDS}
      />,
    );

    expect(screen.getByText("Budget & Spending Analytics")).toBeInTheDocument();
    expect(screen.getByText("2 categories")).toBeInTheDocument();
    expect(screen.getByText("Total spent")).toBeInTheDocument();
    expect(screen.getByText("850 RON")).toBeInTheDocument();

    const groceriesSlice = screen.getByRole("button", {
      name: "Groceries: 450 RON (52.9%)",
    });
    fireEvent.click(groceriesSlice);

    expect(screen.getByText("52.9% of spending")).toBeInTheDocument();
  });

  it("switches to the 6-month trend bar chart and updates readout on month selection", () => {
    render(
      <SpendingAnalyticsCard
        totalSpent="850.00"
        categoryBreakdown={SAMPLE_BREAKDOWN}
        monthlyTrends={SAMPLE_TRENDS}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Monthly Trend" }));

    expect(
      screen.getByRole("img", { name: "6-month income versus expenses bar chart" }),
    ).toBeInTheDocument();
    expect(screen.getByText("+2,800 RON")).toBeInTheDocument();
    expect(screen.getByText("-1,950 RON")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Sep: Income 2,200 RON, Expenses 1,400 RON" }),
    );
    expect(screen.getByText("+2,200 RON")).toBeInTheDocument();
    expect(screen.getByText("-1,400 RON")).toBeInTheDocument();
  });

  it("renders clean empty states when there is no spending or trend data", () => {
    render(<SpendingAnalyticsCard totalSpent="0.00" categoryBreakdown={[]} monthlyTrends={[]} />);

    expect(screen.getByText("No expenses recorded this month")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Monthly Trend" }));
    expect(screen.getByText("No 6-month trend data yet")).toBeInTheDocument();
  });
});
