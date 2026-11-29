export function getCurrentYearMonth(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yearPart, monthPart] = yearMonth.split("-").map(Number);
  const date = new Date(yearPart, monthPart - 1 + deltaMonths, 1);
  return getCurrentYearMonth(date);
}

export function formatMonthLabel(yearMonth: string): string {
  const [yearPart, monthPart] = yearMonth.split("-").map(Number);
  const date = new Date(yearPart, monthPart - 1, 1);
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(date);
}

export function formatAmountRon(value: string | number): string {
  const numeric = typeof value === "string" ? Number.parseFloat(value) : value;
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const hasDecimals = Math.abs(safe % 1) > 0.001;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function getRemainingDaysInMonth(
  yearMonth: string,
  referenceDate: Date = new Date(),
): number | null {
  const currentYm = getCurrentYearMonth(referenceDate);
  if (yearMonth !== currentYm) {
    return null;
  }
  const [yearPart, monthPart] = yearMonth.split("-").map(Number);
  const lastDay = new Date(yearPart, monthPart, 0).getDate();
  return Math.max(0, lastDay - referenceDate.getDate());
}
