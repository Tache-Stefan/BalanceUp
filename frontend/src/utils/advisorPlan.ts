import type { PlanDurationUnit } from "../types/advisor";

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatPrice(amount: number, currency: string): string {
  const formatted = Number.isInteger(amount) ? amount.toString() : amount.toFixed(2);
  return `${formatted} ${currency}`;
}

export function formatPlanDuration(
  value: number | undefined | null,
  unit: PlanDurationUnit | undefined | null,
): string {
  const safeValue = value && value > 0 ? value : 30;
  const safeUnit: PlanDurationUnit = unit === "months" ? "months" : "days";
  if (safeUnit === "months") {
    return safeValue === 1 ? "1 month" : `${safeValue} months`;
  }
  return safeValue === 1 ? "1 day" : `${safeValue} days`;
}

export function computeEstimatedEndDate(
  startsAt: Date,
  value: number | undefined | null,
  unit: PlanDurationUnit | undefined | null,
): Date {
  const safeValue = value && value > 0 ? value : 30;
  const safeUnit: PlanDurationUnit = unit === "months" ? "months" : "days";
  const result = new Date(startsAt.getTime());
  if (safeUnit === "months") {
    const targetMonthIndex = result.getMonth() + safeValue;
    const targetYear = result.getFullYear() + Math.floor(targetMonthIndex / 12);
    const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
    const maxDay = new Date(targetYear, normalizedMonth + 1, 0).getDate();
    result.setFullYear(targetYear, normalizedMonth, Math.min(result.getDate(), maxDay));
    return result;
  }
  result.setDate(result.getDate() + safeValue);
  return result;
}

export function formatDateShort(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) {
    return "—";
  }
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function getEnrollmentTiming(
  startsAtIso: string | null,
  endsAtIso: string | null,
  now: Date = new Date(),
): {
  remainingDays: number | null;
  remainingLabel: string;
  progressPct: number;
} {
  if (!endsAtIso) {
    return {
      remainingDays: null,
      remainingLabel: "Active plan",
      progressPct: 0,
    };
  }
  const endsAt = new Date(endsAtIso);
  if (Number.isNaN(endsAt.getTime())) {
    return {
      remainingDays: null,
      remainingLabel: "Active plan",
      progressPct: 0,
    };
  }

  const msRemaining = endsAt.getTime() - now.getTime();
  const remainingDays = Math.max(0, Math.ceil(msRemaining / (1000 * 60 * 60 * 24)));
  const remainingLabel =
    remainingDays === 0
      ? "Ends today"
      : remainingDays === 1
        ? "1 day remaining"
        : `${remainingDays} days remaining`;

  if (!startsAtIso) {
    return { remainingDays, remainingLabel, progressPct: 0 };
  }
  const startsAt = new Date(startsAtIso);
  const totalMs = endsAt.getTime() - startsAt.getTime();
  if (Number.isNaN(startsAt.getTime()) || totalMs <= 0) {
    return { remainingDays, remainingLabel, progressPct: 100 };
  }
  const elapsedMs = Math.min(totalMs, Math.max(0, now.getTime() - startsAt.getTime()));
  const progressPct = Math.round((elapsedMs / totalMs) * 100);
  return { remainingDays, remainingLabel, progressPct };
}
