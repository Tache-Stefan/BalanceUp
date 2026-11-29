import { useId } from "react";

import { getStreakInfo } from "../../utils/streak";
import "./StreakCard.css";

export interface StreakCardProps {
  currentStreakDays?: number;
  lastActivityDate?: string | null;
  isLoading?: boolean;
  referenceDate?: Date;
  className?: string;
}

function FlameIcon() {
  return (
    <svg
      className="streak-card__icon"
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  );
}

export function StreakCard({
  currentStreakDays = 0,
  lastActivityDate = null,
  isLoading = false,
  referenceDate,
  className = "",
}: StreakCardProps) {
  const tooltipId = useId();
  const wrapperClass = className ? `streak-card-wrapper ${className}` : "streak-card-wrapper";

  if (isLoading) {
    return (
      <div className={wrapperClass}>
        <div
          className="streak-card streak-card--loading"
          role="status"
          aria-live="polite"
          aria-label="Loading streak"
          data-status="loading"
        >
          <span className="streak-card__skeleton-icon" aria-hidden="true" />
          <span className="streak-card__skeleton-text" aria-hidden="true" />
        </div>
      </div>
    );
  }

  const streakInfo = getStreakInfo(currentStreakDays, lastActivityDate, referenceDate);

  return (
    <div className={wrapperClass}>
      <div
        className={`streak-card streak-card--${streakInfo.status}`}
        tabIndex={0}
        title={streakInfo.tooltip}
        aria-label={`${streakInfo.label}. ${streakInfo.statusLabel}. ${streakInfo.tooltip}`}
        aria-describedby={tooltipId}
        data-status={streakInfo.status}
      >
        <FlameIcon />
        <span className="streak-card__label">{streakInfo.label}</span>
        {streakInfo.status !== "inactive" && (
          <span
            className={`streak-card__dot streak-card__dot--${streakInfo.status}`}
            aria-hidden="true"
          />
        )}
      </div>
      <span id={tooltipId} role="tooltip" className="streak-card__tooltip">
        <strong className="streak-card__tooltip-status">{streakInfo.statusLabel}:</strong>{" "}
        {streakInfo.tooltip}
      </span>
    </div>
  );
}
