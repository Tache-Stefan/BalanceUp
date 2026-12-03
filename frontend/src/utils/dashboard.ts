import type { BudgetItem } from "../types/budget";
import type { CategorySpendingBreakdownItem } from "../types/dashboard";
import { formatIsoDate } from "./transaction";

export const DASHBOARD_CATEGORY_COLORS: readonly string[] = [
  "#28543d", // deep forest green
  "#6e8b7a", // muted sage
  "#272b28", // charcoal
  "#9c5642", // warm terracotta
  "#bfa98f", // soft sand
  "#ef6436", // coral accent
  "#3d7a64", // eucalyptus
  "#6b7280", // slate
];

const NAMED_CATEGORY_COLOR_INDEX: Record<string, number> = {
  groceries: 0,
  "food delivery & dining": 0,
  "housing & rent": 1,
  shopping: 2,
  transportation: 3,
  entertainment: 4,
  utilities: 5,
  subscriptions: 6,
  health: 6,
  education: 7,
  "other expense": 7,
};

function hashCategoryKey(value: string): number {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 33) ^ value.charCodeAt(i);
  }
  return Math.abs(hash);
}

export function getCategoryColor(categoryKey: number | string): string {
  if (typeof categoryKey === "string") {
    const normalized = categoryKey.trim().toLowerCase();
    if (normalized in NAMED_CATEGORY_COLOR_INDEX) {
      return DASHBOARD_CATEGORY_COLORS[NAMED_CATEGORY_COLOR_INDEX[normalized]];
    }
    const index = hashCategoryKey(normalized) % DASHBOARD_CATEGORY_COLORS.length;
    return DASHBOARD_CATEGORY_COLORS[index];
  }

  const safeIndex = Math.abs(Math.floor(categoryKey)) % DASHBOARD_CATEGORY_COLORS.length;
  return DASHBOARD_CATEGORY_COLORS[safeIndex];
}

export function buildCategoryColorMap(
  categoryBreakdown: CategorySpendingBreakdownItem[],
  budgets: BudgetItem[] = [],
): Record<number, string> {
  const colorMap: Record<number, string> = {};
  let nextPaletteIndex = 0;

  for (const item of categoryBreakdown) {
    if (colorMap[item.category_id] === undefined) {
      colorMap[item.category_id] =
        DASHBOARD_CATEGORY_COLORS[nextPaletteIndex % DASHBOARD_CATEGORY_COLORS.length];
      nextPaletteIndex += 1;
    }
  }

  const remainingBudgetCategoryIds = [...new Set(budgets.map((budget) => budget.category_id))]
    .filter((categoryId) => colorMap[categoryId] === undefined)
    .sort((a, b) => a - b);

  for (const categoryId of remainingBudgetCategoryIds) {
    colorMap[categoryId] =
      DASHBOARD_CATEGORY_COLORS[nextPaletteIndex % DASHBOARD_CATEGORY_COLORS.length];
    nextPaletteIndex += 1;
  }

  return colorMap;
}

export function toNumberSafe(value: string | number): number {
  const numeric = typeof value === "string" ? Number.parseFloat(value) : value;
  return Number.isFinite(numeric) ? numeric : 0;
}

export function formatShortMonthLabel(monthKey: string): string {
  const parts = monthKey.split("-").map(Number);
  if (parts.length < 2 || parts.some((part) => !Number.isFinite(part))) {
    return monthKey;
  }
  const [year, month] = parts;
  const date = new Date(year, month - 1, 1);
  return new Intl.DateTimeFormat("en-US", { month: "short" }).format(date);
}

export function formatRelativeTransactionDate(
  isoDate: string,
  referenceDate: Date = new Date(),
): string {
  const todayIso = formatIsoDate(referenceDate);
  if (isoDate === todayIso) {
    return "Today";
  }

  const yesterday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - 1,
  );
  if (isoDate === formatIsoDate(yesterday)) {
    return "Yesterday";
  }

  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return isoDate;
  }
  const [year, month, day] = parts;
  const parsed = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(parsed);
}

export function formatIncomeSourcesSubtitle(
  topIncomeCategories: string[],
  incomeTransactionCount: number,
): string {
  if (incomeTransactionCount === 0 || topIncomeCategories.length === 0) {
    return "No income logged this month";
  }
  if (topIncomeCategories.length === 1) {
    return `${topIncomeCategories[0]} (${incomeTransactionCount} ${
      incomeTransactionCount === 1 ? "entry" : "entries"
    })`;
  }
  return `${topIncomeCategories[0]} and ${topIncomeCategories[1].toLowerCase()}`;
}

export function formatBudgetStatusPill(
  onTrackCount: number,
  warningCount: number,
  exceededCount: number,
  totalCount: number,
): string {
  if (totalCount === 0) {
    return "No limits yet";
  }

  const parts: string[] = [`${onTrackCount} of ${totalCount} on track`];
  if (exceededCount > 0) {
    parts.push(`${exceededCount} at limit`);
  }
  if (warningCount > 0) {
    parts.push(`${warningCount} near 80%`);
  }
  return parts.join(" · ");
}

export function formatGoalDeadline(deadline: string | null): string | null {
  if (!deadline) {
    return null;
  }
  const parts = deadline.split("-").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return deadline;
  }
  const [year, month, day] = parts;
  const parsed = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}
