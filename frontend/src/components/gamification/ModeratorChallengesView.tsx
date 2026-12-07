import { useState } from "react";

import type {
  ManagedChallengeItem,
  ManagedChallengeStatus,
  ModeratorChallengesOverview,
} from "../../types/gamification";

type StatusFilterTab = "all" | ManagedChallengeStatus;

export interface ModeratorChallengesViewProps {
  overview: ModeratorChallengesOverview;
  activeTab: StatusFilterTab;
  onTabChange: (tab: StatusFilterTab) => void;
  actionError: string | null;
  endingId: number | null;
  deletingId: number | null;
  onViewDetails: (challenge: ManagedChallengeItem) => void;
  onEdit: (challenge: ManagedChallengeItem) => void;
  onEndEarly: (challenge: ManagedChallengeItem) => void;
  onDelete: (challenge: ManagedChallengeItem) => void;
  onOpenCreate: () => void;
}

const AVATAR_TONES = ["mod-avatar--sage", "mod-avatar--sand", "mod-avatar--slate"];

function parseIsoDate(isoDate: string): Date | null {
  const parts = isoDate.split("-");
  if (parts.length !== 3) {
    return null;
  }
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatDateRange(fromIso: string, untilIso: string): string {
  const fromDate = parseIsoDate(fromIso);
  const untilDate = parseIsoDate(untilIso);
  if (!fromDate || !untilDate) {
    return `${fromIso} – ${untilIso}`;
  }
  const sameYear = fromDate.getFullYear() === untilDate.getFullYear();
  const fromFormatted = fromDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  const untilFormatted = untilDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${fromFormatted} – ${untilFormatted}`;
}

function formatOpensDate(fromIso: string): string {
  const fromDate = parseIsoDate(fromIso);
  if (!fromDate) {
    return `Opens ${fromIso}`;
  }
  const formatted = fromDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  return `Opens ${formatted}`;
}

function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatCategoryPill(categoryName: string | null): string {
  if (!categoryName) {
    return "All Categories";
  }
  if (categoryName === "Food Delivery & Dining") {
    return "Food & Dining";
  }
  return categoryName;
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

export function ModeratorChallengesView({
  overview,
  activeTab,
  onTabChange,
  actionError,
  endingId,
  deletingId,
  onViewDetails,
  onEdit,
  onEndEarly,
  onDelete,
  onOpenCreate,
}: ModeratorChallengesViewProps) {
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);

  const { summary, challenges } = overview;

  const filteredChallenges =
    activeTab === "all"
      ? challenges
      : challenges.filter((challenge) => challenge.status === activeTab);

  const tabs: { id: StatusFilterTab; label: string }[] = [
    { id: "all", label: `All (${summary.all_count})` },
    { id: "active", label: `Active (${summary.active_count})` },
    { id: "upcoming", label: `Upcoming (${summary.upcoming_count})` },
    { id: "completed", label: `Completed (${summary.completed_count})` },
  ];

  return (
    <div className="mod-challenges-page" onClick={() => openMenuId !== null && setOpenMenuId(null)}>
      {actionError && (
        <div className="challenges-inline-alert" role="alert">
          {actionError}
        </div>
      )}

      {/* 3 KPI Summary Cards */}
      <section className="mod-kpi-grid" aria-label="Challenge summary metrics">
        <article className="mod-kpi-card">
          <div className="mod-kpi-card__label">
            <span className="mod-kpi-dot" aria-hidden="true" />
            <span>Active Challenges</span>
          </div>
          <p className="mod-kpi-card__value">{summary.active_challenges_count} Running</p>
          <p className="mod-kpi-card__sub">Currently accepting participants</p>
        </article>

        <article className="mod-kpi-card">
          <div className="mod-kpi-card__label">
            <span>Total Participants</span>
          </div>
          <p className="mod-kpi-card__value">
            {summary.total_participants_count}{" "}
            {summary.total_participants_count === 1 ? "Student" : "Students"}
          </p>
          <p className="mod-kpi-card__sub mod-kpi-card__sub--positive">
            +{summary.new_participants_this_week} this week &middot; unique students
          </p>
        </article>

        <article className="mod-kpi-card">
          <div className="mod-kpi-card__label">
            <span>Completion Rate</span>
          </div>
          <p className="mod-kpi-card__value">{summary.completion_rate}% Success</p>
          <p className="mod-kpi-card__sub">Students who finished without failing</p>
        </article>
      </section>

      {/* Challenges Created by You */}
      <section className="mod-table-section" aria-label="Challenges created by you">
        <div className="mod-table-section__header">
          <h3 className="mod-table-section__title">Challenges Created by You</h3>

          <div className="mod-filter-tabs" role="tablist" aria-label="Filter challenges by status">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`mod-filter-tab${activeTab === tab.id ? " mod-filter-tab--active" : ""}`}
                onClick={() => onTabChange(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredChallenges.length === 0 ? (
          <div className="mod-empty-card">
            <p className="mod-empty-card__text">
              {activeTab === "all"
                ? "You haven't created any periodic challenges yet."
                : `No ${activeTab} challenges found.`}
            </p>
            {activeTab === "all" && (
              <button type="button" className="gamif-btn gamif-btn--primary" onClick={onOpenCreate}>
                + Create New Challenge
              </button>
            )}
          </div>
        ) : (
          <div className="mod-table-card">
            <div className="mod-table-scroll">
              <table className="mod-table">
                <thead>
                  <tr>
                    <th>Challenge &amp; Category</th>
                    <th>Duration &amp; Dates</th>
                    <th>Participants</th>
                    <th>Completion / Failure</th>
                    <th>Reward</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredChallenges.map((challenge) => {
                    const isUpcomingEmpty =
                      challenge.status === "upcoming" && challenge.participants_count === 0;
                    const positiveCount =
                      challenge.status === "completed"
                        ? challenge.completed_count
                        : challenge.on_track_count;
                    const barTotal = positiveCount + challenge.failed_count;
                    const positivePct = barTotal > 0 ? (positiveCount / barTotal) * 100 : 0;
                    const failedPct = barTotal > 0 ? (challenge.failed_count / barTotal) * 100 : 0;

                    return (
                      <tr key={challenge.id}>
                        <td>
                          <div className="mod-cell-challenge">
                            <strong className="mod-cell-challenge__title">{challenge.title}</strong>
                            <span className="mod-category-pill">
                              {formatCategoryPill(challenge.category_name)}
                            </span>
                          </div>
                        </td>

                        <td>
                          <div className="mod-cell-dates">
                            <span className="mod-cell-dates__duration">
                              {challenge.duration_days}{" "}
                              {challenge.duration_days === 1 ? "Day" : "Days"}
                            </span>
                            <span className="mod-cell-dates__range">
                              {formatDateRange(challenge.available_from, challenge.available_until)}
                            </span>
                          </div>
                        </td>

                        <td>
                          {isUpcomingEmpty ? (
                            <span className="mod-cell-opens">
                              {formatOpensDate(challenge.available_from)}
                            </span>
                          ) : (
                            <div className="mod-cell-participants">
                              <span className="mod-cell-participants__count">
                                {challenge.participants_count} joined
                              </span>
                              {challenge.participant_previews.length > 0 && (
                                <div className="mod-avatar-stack" aria-hidden="true">
                                  {challenge.participant_previews.map((preview, idx) => (
                                    <span
                                      key={preview.user_id}
                                      className={`mod-avatar ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}
                                      title={preview.display_name}
                                    >
                                      {getInitials(preview.display_name)}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td>
                          {isUpcomingEmpty ? (
                            <span className="mod-cell-muted">Not started</span>
                          ) : (
                            <div className="mod-cell-progress">
                              <span className="mod-cell-progress__good">
                                {positiveCount}{" "}
                                {challenge.status === "completed" ? "completed" : "on track"}
                              </span>
                              <div className="mod-dual-bar" aria-hidden="true">
                                {positivePct > 0 && (
                                  <span
                                    className="mod-dual-bar__good"
                                    style={{ width: `${positivePct}%` }}
                                  />
                                )}
                                {failedPct > 0 && (
                                  <span
                                    className="mod-dual-bar__fail"
                                    style={{ width: `${failedPct}%` }}
                                  />
                                )}
                              </div>
                              <span className="mod-cell-progress__fail">
                                {challenge.failed_count} failed
                              </span>
                            </div>
                          )}
                        </td>

                        <td>
                          <span className="mod-cell-reward">+{challenge.points_reward} Points</span>
                        </td>

                        <td>
                          <span className={`mod-status-pill mod-status-pill--${challenge.status}`}>
                            {formatStatusLabel(challenge.status)}
                          </span>
                        </td>

                        <td>
                          <div className="mod-cell-actions">
                            <div className="mod-cell-actions__row">
                              <button
                                type="button"
                                className="mod-action-link mod-action-link--primary"
                                onClick={() => onViewDetails(challenge)}
                              >
                                View Details
                              </button>
                              <button
                                type="button"
                                className="mod-action-link"
                                onClick={() => onEdit(challenge)}
                              >
                                Edit
                              </button>
                              <div
                                className="mod-more-wrap"
                                onClick={(event) => event.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className="mod-more-btn"
                                  aria-label={`More actions for ${challenge.title}`}
                                  aria-expanded={openMenuId === challenge.id}
                                  onClick={() =>
                                    setOpenMenuId((prev) =>
                                      prev === challenge.id ? null : challenge.id,
                                    )
                                  }
                                >
                                  &hellip;
                                </button>
                                {openMenuId === challenge.id && (
                                  <div className="mod-more-menu" role="menu">
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        onViewDetails(challenge);
                                      }}
                                    >
                                      View Details
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        onEdit(challenge);
                                      }}
                                    >
                                      Edit Challenge
                                    </button>
                                    {challenge.status === "active" && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="mod-more-menu__danger"
                                        disabled={endingId === challenge.id}
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          onEndEarly(challenge);
                                        }}
                                      >
                                        {endingId === challenge.id ? "Ending..." : "End Early"}
                                      </button>
                                    )}
                                    {challenge.participants_count === 0 && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="mod-more-menu__danger"
                                        disabled={deletingId === challenge.id}
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          onDelete(challenge);
                                        }}
                                      >
                                        {deletingId === challenge.id ? "Deleting..." : "Delete"}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {challenge.status === "active" && (
                              <button
                                type="button"
                                className="mod-action-link mod-action-link--danger"
                                disabled={endingId === challenge.id}
                                onClick={() => onEndEarly(challenge)}
                              >
                                {endingId === challenge.id ? "Ending..." : "End Early"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
