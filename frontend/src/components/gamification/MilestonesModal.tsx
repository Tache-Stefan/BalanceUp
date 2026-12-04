import { useEffect } from "react";

import type { BadgeProgressItem } from "../../types/gamification";

export interface MilestonesModalProps {
  isOpen: boolean;
  badges: BadgeProgressItem[];
  totalPoints: number;
  selectedBadge: BadgeProgressItem | null;
  onSelectBadge: (badge: BadgeProgressItem | null) => void;
  onClose: () => void;
}

function formatUnlockedDate(isoString: string | null): string {
  if (!isoString) {
    return "";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatCriteriaLabel(badge: BadgeProgressItem): string {
  switch (badge.criteria_type) {
    case "points":
      return `${badge.criteria_value} pts`;
    case "streak_days":
      return `${badge.criteria_value}-day streak`;
    case "challenges_completed":
      return `${badge.criteria_value} ${badge.criteria_value === 1 ? "challenge" : "challenges"}`;
  }
}

function BadgeGlyph({ icon, size = 28 }: { icon: string | null; size?: number }) {
  switch (icon) {
    case "piggy-bank":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z" />
          <path d="M2 9v1c0 1.1.9 2 2 2h1" />
          <path d="M16 11h.01" />
        </svg>
      );
    case "trophy":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
          <path d="M4 22h16" />
          <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
          <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
          <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
        </svg>
      );
    case "flame":
    case "fire":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
        </svg>
      );
    default:
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="8" r="6" />
          <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
        </svg>
      );
  }
}

export function MilestonesModal({
  isOpen,
  badges,
  totalPoints,
  selectedBadge,
  onSelectBadge,
  onClose,
}: MilestonesModalProps) {
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="gamif-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="milestones-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="gamif-modal">
        <header className="gamif-modal__header">
          <div>
            <h3 id="milestones-modal-title" className="gamif-modal__title">
              {selectedBadge ? "Badge Details" : "All Badges & Milestones"}
            </h3>
            <p className="gamif-modal__subtitle">
              {selectedBadge
                ? "Small habits. Meaningful milestones."
                : "Track your progress across points, streaks, and completed quests."}
            </p>
          </div>
          <button
            type="button"
            className="gamif-modal__close"
            aria-label="Close modal"
            onClick={onClose}
          >
            &times;
          </button>
        </header>

        {selectedBadge ? (
          <div className="badge-detail-body">
            <div
              className={`badge-detail__medallion${
                selectedBadge.is_unlocked ? " badge-detail__medallion--unlocked" : ""
              }`}
            >
              <BadgeGlyph icon={selectedBadge.icon} size={36} />
            </div>

            <h4 className="badge-detail__name">{selectedBadge.name}</h4>

            <span
              className={`badge-detail__status-pill${
                selectedBadge.is_unlocked
                  ? " badge-detail__status-pill--unlocked"
                  : " badge-detail__status-pill--locked"
              }`}
            >
              {selectedBadge.is_unlocked
                ? `✓ Unlocked ${formatUnlockedDate(selectedBadge.awarded_at)}`
                : `Locked • ${selectedBadge.current_value} / ${selectedBadge.criteria_value}`}
            </span>

            <div className="badge-detail__info-box">
              <p className="badge-detail__info-label">
                {selectedBadge.is_unlocked ? "How you earned it" : "How to unlock"}
              </p>
              <p className="badge-detail__info-desc">
                {selectedBadge.description ||
                  `Reach ${formatCriteriaLabel(selectedBadge)} to unlock this badge.`}
              </p>
              <p className="badge-detail__info-balance">Current Balance: {totalPoints} Points</p>
            </div>
          </div>
        ) : (
          <div className="milestones-list">
            {badges.map((badge) => (
              <button
                key={badge.id}
                type="button"
                className={`milestone-row${badge.is_unlocked ? " milestone-row--unlocked" : ""}`}
                onClick={() => onSelectBadge(badge)}
              >
                <span
                  className={`milestone-row__icon${
                    badge.is_unlocked ? " milestone-row__icon--unlocked" : ""
                  }`}
                >
                  <BadgeGlyph icon={badge.icon} size={20} />
                </span>
                <span className="milestone-row__content">
                  <span className="milestone-row__top">
                    <strong className="milestone-row__name">{badge.name}</strong>
                    <span className="milestone-row__status">
                      {badge.is_unlocked
                        ? `Unlocked ${formatUnlockedDate(badge.awarded_at)}`
                        : `${badge.current_value} / ${badge.criteria_value} (${badge.progress_percentage}%)`}
                    </span>
                  </span>
                  <span className="milestone-row__desc">
                    {badge.description || `Target: ${formatCriteriaLabel(badge)}`}
                  </span>
                  <span className="milestone-row__bar" aria-hidden="true">
                    <span
                      className="milestone-row__bar-fill"
                      style={{ width: `${Math.min(100, badge.progress_percentage)}%` }}
                    />
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}

        <footer className="gamif-modal__footer">
          {selectedBadge ? (
            <button
              type="button"
              className="gamif-btn gamif-btn--ghost"
              onClick={() => onSelectBadge(null)}
            >
              &larr; All milestones
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="gamif-btn gamif-btn--secondary" onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}
