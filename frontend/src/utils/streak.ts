export type StreakStatus = "inactive" | "logged" | "pending";

export interface StreakInfo {
  days: number;
  label: string;
  status: StreakStatus;
  statusLabel: string;
  tooltip: string;
}

export function getLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatStreakLabel(days: number): string {
  const safeDays = Number.isFinite(days) ? Math.max(0, Math.floor(days)) : 0;
  return `${safeDays}-Day Streak`;
}

export function getStreakInfo(
  currentStreakDays: number,
  lastActivityDate: string | null,
  referenceDate: Date = new Date(),
): StreakInfo {
  const days = Number.isFinite(currentStreakDays) ? Math.max(0, Math.floor(currentStreakDays)) : 0;
  const label = formatStreakLabel(days);

  if (days === 0) {
    return {
      days,
      label,
      status: "inactive",
      statusLabel: "Start today",
      tooltip: "Log a transaction today to start your daily streak.",
    };
  }

  const today = getLocalIsoDate(referenceDate);
  const yesterdayDate = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - 1,
  );
  const yesterday = getLocalIsoDate(yesterdayDate);

  if (lastActivityDate && lastActivityDate >= today) {
    return {
      days,
      label,
      status: "logged",
      statusLabel: "Logged today",
      tooltip: "Today's activity is logged. Your streak is safe!",
    };
  }

  if (!lastActivityDate || lastActivityDate === yesterday) {
    return {
      days,
      label,
      status: "pending",
      statusLabel: "Pending today",
      tooltip: "Log a transaction today to keep your streak going!",
    };
  }

  return {
    days,
    label,
    status: "pending",
    statusLabel: "Pending today",
    tooltip: "Log a transaction today to restart your streak!",
  };
}
