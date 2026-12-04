import type {
  CategoryType,
  DateRangePreset,
  TransactionItem,
  TransactionSortOption,
} from "../types/transaction";

export type CategoryPillTone = "sage" | "rose" | "amber" | "slate";

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatIsoDate(date: Date): string {
  return `${date.getFullYear()}-${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())}`;
}

export function getTodayDateString(referenceDate: Date = new Date()): string {
  return formatIsoDate(referenceDate);
}

export function getCurrentMonthValue(referenceDate: Date = new Date()): string {
  return `${referenceDate.getFullYear()}-${padTwo(referenceDate.getMonth() + 1)}`;
}

export function formatTransactionDate(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return isoDate;
  }
  const [year, month, day] = parts;
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).format(date);
}

export function formatSignedAmountRon(value: string | number, type: CategoryType): string {
  const numeric = typeof value === "string" ? Number.parseFloat(value) : value;
  const safe = Number.isFinite(numeric) ? Math.abs(numeric) : 0;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  const sign = type === "income" ? "+" : "-";
  return `${sign}${formatted} RON`;
}

export function getDateRangeBounds(
  preset: DateRangePreset,
  referenceDate: Date = new Date(),
  selectedMonth?: string,
): { startDate?: string; endDate?: string } {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();

  switch (preset) {
    case "this_month": {
      const start = new Date(year, month, 1);
      const end = new Date(year, month + 1, 0);
      return { startDate: formatIsoDate(start), endDate: formatIsoDate(end) };
    }
    case "last_month": {
      const start = new Date(year, month - 1, 1);
      const end = new Date(year, month, 0);
      return { startDate: formatIsoDate(start), endDate: formatIsoDate(end) };
    }
    case "specific_month": {
      const match = selectedMonth?.match(/^(\d{4})-(\d{2})$/);
      if (match) {
        const parsedYear = Number(match[1]);
        const parsedMonth = Number(match[2]);
        if (parsedMonth >= 1 && parsedMonth <= 12) {
          const start = new Date(parsedYear, parsedMonth - 1, 1);
          const end = new Date(parsedYear, parsedMonth, 0);
          return { startDate: formatIsoDate(start), endDate: formatIsoDate(end) };
        }
      }
      const start = new Date(year, month, 1);
      const end = new Date(year, month + 1, 0);
      return { startDate: formatIsoDate(start), endDate: formatIsoDate(end) };
    }
    case "last_30_days": {
      const end = new Date(year, month, referenceDate.getDate());
      const start = new Date(year, month, referenceDate.getDate() - 29);
      return { startDate: formatIsoDate(start), endDate: formatIsoDate(end) };
    }
    case "this_year": {
      const start = new Date(year, 0, 1);
      const end = new Date(year, 11, 31);
      return { startDate: formatIsoDate(start), endDate: formatIsoDate(end) };
    }
    case "all_time":
    default:
      return {};
  }
}

export function getDateRangeOptionLabels(
  referenceDate: Date = new Date(),
): Record<DateRangePreset, string> {
  const monthFmt = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });
  const thisMonthDate = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
  const lastMonthDate = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1);

  return {
    this_month: `This Month (${monthFmt.format(thisMonthDate)})`,
    last_month: `Last Month (${monthFmt.format(lastMonthDate)})`,
    specific_month: "Specific Month...",
    last_30_days: "Last 30 Days",
    this_year: `This Year (${referenceDate.getFullYear()})`,
    all_time: "All Time",
  };
}

export function getCategoryPillTone(
  categoryName: string,
  categoryType: CategoryType,
): CategoryPillTone {
  if (categoryType === "income") {
    return "sage";
  }

  const normalized = categoryName.toLowerCase();
  if (normalized.includes("transport")) {
    return "rose";
  }
  if (normalized.includes("shop")) {
    return "amber";
  }
  if (
    normalized.includes("entertain") ||
    normalized.includes("subscrip") ||
    normalized.includes("educat") ||
    normalized.includes("other")
  ) {
    return "slate";
  }
  return "sage";
}

export function getBrowserTimezone(): string | undefined {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.trim().length > 0 ? tz : undefined;
  } catch {
    return undefined;
  }
}

export function isNumericSearchQuery(query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) {
    return false;
  }
  return /^[+-]?\d+([.,]\d*)?$/.test(trimmed);
}

export function matchesTransactionSearch(transaction: TransactionItem, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return true;
  }

  if (transaction.description?.toLowerCase().includes(normalized)) {
    return true;
  }
  if (transaction.category.name.toLowerCase().includes(normalized)) {
    return true;
  }

  const normalizedAmountQuery = normalized.replace(",", ".");
  const rawAmount = transaction.amount.toLowerCase();
  const formattedAmount = formatSignedAmountRon(
    transaction.amount,
    transaction.category.type,
  ).toLowerCase();

  return (
    rawAmount.includes(normalizedAmountQuery) ||
    formattedAmount.includes(normalized) ||
    formattedAmount.replace(/,/g, "").includes(normalizedAmountQuery)
  );
}

export function sortTransactions(
  items: TransactionItem[],
  sortBy: TransactionSortOption,
): TransactionItem[] {
  const copy = [...items];

  const compareNewest = (a: TransactionItem, b: TransactionItem): number => {
    if (a.transaction_date !== b.transaction_date) {
      return b.transaction_date.localeCompare(a.transaction_date);
    }
    if (a.created_at !== b.created_at) {
      return b.created_at.localeCompare(a.created_at);
    }
    return b.id - a.id;
  };

  switch (sortBy) {
    case "oldest":
      return copy.sort((a, b) => -compareNewest(a, b));
    case "highest":
      return copy.sort((a, b) => {
        const diff = Number.parseFloat(b.amount) - Number.parseFloat(a.amount);
        return diff !== 0 ? diff : compareNewest(a, b);
      });
    case "lowest":
      return copy.sort((a, b) => {
        const diff = Number.parseFloat(a.amount) - Number.parseFloat(b.amount);
        return diff !== 0 ? diff : compareNewest(a, b);
      });
    case "newest":
    default:
      return copy.sort(compareNewest);
  }
}
