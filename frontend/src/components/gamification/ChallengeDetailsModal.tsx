import { useEffect } from "react";

import type { ManagedChallengeDetail, ManagedChallengeStatus } from "../../types/gamification";

export interface ChallengeDetailsModalProps {
  isOpen: boolean;
  detail: ManagedChallengeDetail | null;
  isLoading: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onEdit: () => void;
  onEndEarly: () => void;
  isEnding: boolean;
}

function formatDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length === 3) {
    const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
  }
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatStatusLabel(status: ManagedChallengeStatus): string {
  switch (status) {
    case "active":
      return "Active";
    case "upcoming":
      return "Upcoming";
    case "completed":
      return "Completed";
  }
}

function formatRon(amount: string): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) {
    return amount;
  }
  return num.toLocaleString("en-US", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export function ChallengeDetailsModal({
  isOpen,
  detail,
  isLoading,
  errorMessage,
  onClose,
  onEdit,
  onEndEarly,
  isEnding,
}: ChallengeDetailsModalProps) {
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
      aria-labelledby="challenge-details-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="gamif-modal gamif-modal--details">
        <header className="gamif-modal__header">
          <div>
            <h3 id="challenge-details-title" className="gamif-modal__title">
              {detail ? detail.title : "Challenge Details"}
            </h3>
            <p className="gamif-modal__subtitle">
              {detail
                ? `${detail.category_name || "All Categories"} • ${detail.duration_days} ${
                    detail.duration_days === 1 ? "day" : "days"
                  } • +${detail.points_reward} Points`
                : "Review challenge settings and participant progress."}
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

        <div className="challenge-details-body">
          {isLoading && (
            <p className="challenge-details__loading" role="status">
              Loading challenge details...
            </p>
          )}

          {!isLoading && errorMessage && (
            <div className="gamif-form__alert" role="alert">
              {errorMessage}
            </div>
          )}

          {!isLoading && !errorMessage && detail && (
            <>
              <div className="challenge-details__meta-grid">
                <div className="challenge-details__meta-card">
                  <span className="challenge-details__meta-label">Status</span>
                  <span className={`mod-status-pill mod-status-pill--${detail.status}`}>
                    {formatStatusLabel(detail.status)}
                  </span>
                </div>
                <div className="challenge-details__meta-card">
                  <span className="challenge-details__meta-label">Availability Window</span>
                  <strong>
                    {formatDate(detail.available_from)} &ndash; {formatDate(detail.available_until)}
                  </strong>
                </div>
                <div className="challenge-details__meta-card">
                  <span className="challenge-details__meta-label">Spending Limit</span>
                  <strong>
                    {Number(detail.max_amount) === 0
                      ? "0 RON (No spend allowed)"
                      : `${formatRon(detail.max_amount)} RON`}
                  </strong>
                </div>
                <div className="challenge-details__meta-card">
                  <span className="challenge-details__meta-label">Participants</span>
                  <strong>
                    {detail.participants_count} joined ({detail.on_track_count} on track,{" "}
                    {detail.completed_count} completed, {detail.failed_count} failed)
                  </strong>
                </div>
              </div>

              <div className="challenge-details__rule">
                <span className="challenge-details__meta-label">Short Description / Rule</span>
                <p>
                  {detail.description ||
                    "No expenses allowed in the selected category during this period."}
                </p>
              </div>

              <div className="challenge-details__participants">
                <h4 className="challenge-details__section-title">
                  Enrolled Students ({detail.participants.length})
                </h4>

                {detail.participants.length === 0 ? (
                  <p className="challenge-details__empty">
                    No students have enrolled in this challenge yet.
                  </p>
                ) : (
                  <div className="challenge-details__table-wrap">
                    <table className="challenge-details__table">
                      <thead>
                        <tr>
                          <th>Student</th>
                          <th>Progress</th>
                          <th>Spent</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.participants.map((participant) => (
                          <tr key={participant.id}>
                            <td>
                              <div className="challenge-details__student">
                                <strong>{participant.display_name}</strong>
                                <span>{participant.email}</span>
                              </div>
                            </td>
                            <td>
                              Day {participant.elapsed_days} / {detail.duration_days} (
                              {Math.round(participant.progress_percentage)}%)
                            </td>
                            <td>{formatRon(participant.spent_amount)} RON</td>
                            <td>
                              <span
                                className={`participant-status participant-status--${participant.status}`}
                              >
                                {participant.status === "active"
                                  ? "On track"
                                  : participant.status === "completed"
                                    ? "Completed"
                                    : "Failed"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <footer className="gamif-modal__footer">
          <div>
            {detail && detail.status === "active" && (
              <button
                type="button"
                className="gamif-btn gamif-btn--danger-ghost"
                disabled={isEnding}
                onClick={onEndEarly}
              >
                {isEnding ? "Ending..." : "End Early"}
              </button>
            )}
          </div>
          <div className="gamif-modal__footer-actions">
            {detail && (
              <button type="button" className="gamif-btn gamif-btn--secondary" onClick={onEdit}>
                Edit Challenge
              </button>
            )}
            <button type="button" className="gamif-btn gamif-btn--primary" onClick={onClose}>
              Close
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
