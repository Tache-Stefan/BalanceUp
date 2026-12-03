import { describe, expect, it } from "vitest";

import {
  buildCategoryColorMap,
  DASHBOARD_CATEGORY_COLORS,
  formatBudgetStatusPill,
  formatGoalDeadline,
  formatIncomeSourcesSubtitle,
  formatRelativeTransactionDate,
  formatShortMonthLabel,
  getCategoryColor,
  toNumberSafe,
} from "./dashboard";

describe("dashboard utils", () => {
  it("assigns deterministic category colors by category id or normalized name", () => {
    expect(getCategoryColor(0)).toBe(DASHBOARD_CATEGORY_COLORS[0]);
    expect(getCategoryColor(DASHBOARD_CATEGORY_COLORS.length)).toBe(DASHBOARD_CATEGORY_COLORS[0]);
    expect(getCategoryColor("Entertainment")).toBe(getCategoryColor("  entertainment "));
    expect(getCategoryColor("Custom Hobby")).toBe(getCategoryColor("custom hobby"));
    expect(DASHBOARD_CATEGORY_COLORS).toContain(getCategoryColor("Custom Hobby"));
  });

  it("builds a shared category color map keyed by category_id regardless of sort order", () => {
    const colorMap = buildCategoryColorMap(
      [
        { category_id: 9, category_name: "Housing & Rent", amount: "800.00", percentage_share: 64 },
        { category_id: 13, category_name: "Entertainment", amount: "450.00", percentage_share: 36 },
      ],
      [
        {
          id: 1,
          user_id: 1,
          category_id: 13,
          category_name: "Entertainment",
          category_type: "expense",
          month: "2026-11-01",
          limit_amount: "600.00",
          spent_amount: "450.00",
          remaining_amount: "150.00",
          percentage_used: 75,
          alert_level: "under_80",
          created_at: "2026-11-01T00:00:00Z",
        },
        {
          id: 2,
          user_id: 1,
          category_id: 16,
          category_name: "Shopping",
          category_type: "expense",
          month: "2026-11-01",
          limit_amount: "300.00",
          spent_amount: "0.00",
          remaining_amount: "300.00",
          percentage_used: 0,
          alert_level: "under_80",
          created_at: "2026-11-01T00:00:00Z",
        },
      ],
    );

    expect(colorMap[9]).toBe(DASHBOARD_CATEGORY_COLORS[0]);
    expect(colorMap[13]).toBe(DASHBOARD_CATEGORY_COLORS[1]);
    expect(colorMap[16]).toBe(DASHBOARD_CATEGORY_COLORS[2]);
  });

  it("parses numeric strings safely", () => {
    expect(toNumberSafe("1950.50")).toBe(1950.5);
    expect(toNumberSafe("invalid")).toBe(0);
    expect(toNumberSafe(42)).toBe(42);
  });

  it("formats short month labels from YYYY-MM keys", () => {
    expect(formatShortMonthLabel("2026-11")).toBe("Nov");
    expect(formatShortMonthLabel("2026-01")).toBe("Jan");
  });

  it("formats transaction dates as Today, Yesterday, or Month Day", () => {
    const ref = new Date(2026, 10, 26); // Nov 26, 2026
    expect(formatRelativeTransactionDate("2026-11-26", ref)).toBe("Today");
    expect(formatRelativeTransactionDate("2026-11-25", ref)).toBe("Yesterday");
    expect(formatRelativeTransactionDate("2026-11-22", ref)).toBe("Nov 22");
  });

  it("formats income source subtitles cleanly", () => {
    expect(formatIncomeSourcesSubtitle([], 0)).toBe("No income logged this month");
    expect(formatIncomeSourcesSubtitle(["Salary"], 1)).toBe("Salary (1 entry)");
    expect(formatIncomeSourcesSubtitle(["Salary", "Scholarship"], 2)).toBe(
      "Salary and scholarship",
    );
  });

  it("formats budget status summary pills", () => {
    expect(formatBudgetStatusPill(0, 0, 0, 0)).toBe("No limits yet");
    expect(formatBudgetStatusPill(5, 0, 1, 6)).toBe("5 of 6 on track · 1 at limit");
    expect(formatBudgetStatusPill(3, 2, 1, 6)).toBe("3 of 6 on track · 1 at limit · 2 near 80%");
  });

  it("formats optional goal deadlines", () => {
    expect(formatGoalDeadline(null)).toBeNull();
    expect(formatGoalDeadline("2027-06-01")).toBe("Jun 1, 2027");
  });
});
