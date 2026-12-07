import { useCallback, useEffect, useState } from "react";

import { ChallengeDetailsModal } from "../components/gamification/ChallengeDetailsModal";
import { CreateChallengeModal } from "../components/gamification/CreateChallengeModal";
import { MilestonesModal } from "../components/gamification/MilestonesModal";
import { ModeratorChallengesView } from "../components/gamification/ModeratorChallengesView";
import { AppLayout } from "../components/layout/AppLayout";
import { useAuth } from "../hooks/useAuth";
import { getExpenseCategories } from "../services/budgetService";
import {
  createChallenge,
  deleteChallenge,
  endChallengeEarly,
  getGamificationOverview,
  getManagedChallengeDetail,
  getModeratorChallengesOverview,
  joinChallenge,
  updateChallenge,
} from "../services/gamificationService";
import type { CategoryItem } from "../types/budget";
import type {
  BadgeProgressItem,
  ChallengeCreatePayload,
  ChallengeFilterTag,
  ChallengeItem,
  ChallengeUpdatePayload,
  GamificationOverview,
  ManagedChallengeDetail,
  ManagedChallengeItem,
  ManagedChallengeStatus,
  ModeratorChallengesOverview,
  UserChallengeItem,
} from "../types/gamification";
import "./ChallengesPage.css";

type CatalogTab = "all" | ChallengeFilterTag;
type ModeratorTab = "all" | ManagedChallengeStatus;

const CATALOG_TABS: { id: CatalogTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
  { id: "budgeting", label: "Budgeting" },
];

function FlameIcon() {
  return (
    <svg
      width="16"
      height="16"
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

function TrophyIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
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
}

function ShieldIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function DocumentUploadIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <path d="M12 18v-6" />
      <path d="m9 15 3-3 3 3" />
    </svg>
  );
}

function BagIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <line x1="3" y1="6" x2="21" y2="6" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </svg>
  );
}

function ChefHatIcon() {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z" />
      <line x1="6" y1="17" x2="18" y2="17" />
    </svg>
  );
}

function CoffeeCupIcon() {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
      <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
      <line x1="6" y1="2" x2="6" y2="4" />
      <line x1="10" y1="2" x2="10" y2="4" />
      <line x1="14" y1="2" x2="14" y2="4" />
    </svg>
  );
}

function RibbonIcon() {
  return (
    <svg
      width="22"
      height="22"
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

function LockMiniIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function formatTagLabel(tag: ChallengeFilterTag): string {
  switch (tag) {
    case "weekly":
      return "Weekly";
    case "monthly":
      return "Monthly";
    case "budgeting":
      return "Budgeting";
  }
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

function getTierDisplayName(badge: BadgeProgressItem): string {
  if (badge.criteria_type !== "points") {
    return badge.name;
  }
  if (badge.criteria_value <= 100) {
    return "Bronze";
  }
  if (badge.criteria_value <= 300) {
    return "Silver Saver";
  }
  return "Gold";
}

function ChallengeQuestIcon({
  title,
  categoryName,
  tag,
}: {
  title: string;
  categoryName: string | null;
  tag: ChallengeFilterTag;
}) {
  const hay = `${title} ${categoryName ?? ""}`.toLowerCase();
  if (hay.includes("food") || hay.includes("delivery") || hay.includes("dining")) {
    return <ChefHatIcon />;
  }
  if (hay.includes("weekend") || hay.includes("leisure") || hay.includes("coffee")) {
    return <CoffeeCupIcon />;
  }
  if (tag === "budgeting") {
    return <ShieldIcon />;
  }
  if (tag === "monthly") {
    return <DocumentUploadIcon />;
  }
  return <BagIcon />;
}

export function ChallengesPage() {
  const { user, refreshUser } = useAuth();
  const isModerator = user?.role === "moderator";

  // Student view state
  const [overview, setOverview] = useState<GamificationOverview | null>(null);
  const [activeTab, setActiveTab] = useState<CatalogTab>("all");
  const [joiningId, setJoiningId] = useState<number | null>(null);
  const [isMilestonesOpen, setIsMilestonesOpen] = useState(false);
  const [selectedBadge, setSelectedBadge] = useState<BadgeProgressItem | null>(null);

  // Moderator view state
  const [modOverview, setModOverview] = useState<ModeratorChallengesOverview | null>(null);
  const [modTab, setModTab] = useState<ModeratorTab>("all");
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingChallenge, setEditingChallenge] = useState<ManagedChallengeItem | null>(null);
  const [endingId, setEndingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Moderator detail modal state
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [detailData, setDetailData] = useState<ManagedChallengeDetail | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Shared loading/error state
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const reloadData = useCallback(() => {
    setIsLoading(true);
    setErrorMessage(null);
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function fetchAll() {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        if (isModerator) {
          const [managedData, expenseCats] = await Promise.all([
            getModeratorChallengesOverview(),
            getExpenseCategories(),
          ]);
          if (cancelled) {
            return;
          }
          setModOverview(managedData);
          setCategories(expenseCats);
        } else {
          const overviewData = await getGamificationOverview();
          if (cancelled) {
            return;
          }
          setOverview(overviewData);
        }
      } catch (error: unknown) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : isModerator
                ? "Unable to load challenges management dashboard."
                : "Unable to load challenges and badges.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void fetchAll();
    return () => {
      cancelled = true;
    };
  }, [isModerator, refreshTick]);

  // Student actions
  const handleJoinChallenge = async (challenge: ChallengeItem) => {
    if (joiningId !== null) {
      return;
    }
    setJoiningId(challenge.id);
    setActionError(null);
    try {
      await joinChallenge(challenge.id);
      const updatedOverview = await getGamificationOverview();
      setOverview(updatedOverview);
      void refreshUser();
    } catch (error: unknown) {
      setActionError(
        error instanceof Error ? error.message : "Could not join this challenge. Please try again.",
      );
    } finally {
      setJoiningId(null);
    }
  };

  const openAllMilestones = () => {
    setSelectedBadge(null);
    setIsMilestonesOpen(true);
  };

  const openBadgeDetail = (badge: BadgeProgressItem) => {
    setSelectedBadge(badge);
    setIsMilestonesOpen(true);
  };

  // Moderator actions
  const openCreateModal = () => {
    setEditingChallenge(null);
    setIsCreateModalOpen(true);
  };

  const openEditModal = (challenge: ManagedChallengeItem) => {
    setIsDetailsOpen(false);
    setEditingChallenge(challenge);
    setIsCreateModalOpen(true);
  };

  const handleCreateChallenge = async (payload: ChallengeCreatePayload) => {
    await createChallenge(payload);
    setIsCreateModalOpen(false);
    setEditingChallenge(null);
    const updated = await getModeratorChallengesOverview();
    setModOverview(updated);
  };

  const handleUpdateChallenge = async (challengeId: number, payload: ChallengeUpdatePayload) => {
    await updateChallenge(challengeId, payload);
    setIsCreateModalOpen(false);
    setEditingChallenge(null);
    const updated = await getModeratorChallengesOverview();
    setModOverview(updated);
  };

  const handleViewDetails = async (challenge: ManagedChallengeItem) => {
    setIsDetailsOpen(true);
    setIsDetailLoading(true);
    setDetailError(null);
    setDetailData(null);
    try {
      const detail = await getManagedChallengeDetail(challenge.id);
      setDetailData(detail);
    } catch (error: unknown) {
      setDetailError(error instanceof Error ? error.message : "Unable to load challenge details.");
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleEndEarly = async (challenge: ManagedChallengeItem) => {
    if (endingId !== null) {
      return;
    }
    setEndingId(challenge.id);
    setActionError(null);
    try {
      await endChallengeEarly(challenge.id);
      const updated = await getModeratorChallengesOverview();
      setModOverview(updated);
      if (isDetailsOpen && detailData?.id === challenge.id) {
        const refreshedDetail = await getManagedChallengeDetail(challenge.id);
        setDetailData(refreshedDetail);
      }
    } catch (error: unknown) {
      setActionError(
        error instanceof Error ? error.message : "Could not end this challenge early.",
      );
    } finally {
      setEndingId(null);
    }
  };

  const handleDeleteChallenge = async (challenge: ManagedChallengeItem) => {
    if (deletingId !== null) {
      return;
    }
    setDeletingId(challenge.id);
    setActionError(null);
    try {
      await deleteChallenge(challenge.id);
      const updated = await getModeratorChallengesOverview();
      setModOverview(updated);
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : "Could not delete this challenge.");
    } finally {
      setDeletingId(null);
    }
  };

  // Moderator Layout
  if (isModerator) {
    const moderatorHeaderActions = (
      <button type="button" className="challenges-create-btn" onClick={openCreateModal}>
        + Create New Challenge
      </button>
    );

    return (
      <AppLayout
        title="Challenges Management"
        subtitle="Create, monitor, and manage financial habit challenges for students."
        headerActions={moderatorHeaderActions}
      >
        {isLoading && (
          <div className="challenges-state-card" role="status">
            Loading your challenges management dashboard...
          </div>
        )}

        {!isLoading && errorMessage && (
          <div className="challenges-state-card challenges-state-card--error" role="alert">
            <p>{errorMessage}</p>
            <button type="button" className="gamif-btn gamif-btn--primary" onClick={reloadData}>
              Retry
            </button>
          </div>
        )}

        {!isLoading && !errorMessage && modOverview && (
          <ModeratorChallengesView
            overview={modOverview}
            activeTab={modTab}
            onTabChange={setModTab}
            actionError={actionError}
            endingId={endingId}
            deletingId={deletingId}
            onViewDetails={(challenge) => void handleViewDetails(challenge)}
            onEdit={openEditModal}
            onEndEarly={(challenge) => void handleEndEarly(challenge)}
            onDelete={(challenge) => void handleDeleteChallenge(challenge)}
            onOpenCreate={openCreateModal}
          />
        )}

        <CreateChallengeModal
          isOpen={isCreateModalOpen}
          categories={categories}
          editingChallenge={editingChallenge}
          onClose={() => {
            setIsCreateModalOpen(false);
            setEditingChallenge(null);
          }}
          onCreate={handleCreateChallenge}
          onUpdate={handleUpdateChallenge}
        />

        <ChallengeDetailsModal
          isOpen={isDetailsOpen}
          detail={detailData}
          isLoading={isDetailLoading}
          errorMessage={detailError}
          onClose={() => {
            setIsDetailsOpen(false);
            setDetailData(null);
            setDetailError(null);
          }}
          onEdit={() => {
            if (detailData) {
              openEditModal(detailData);
            }
          }}
          onEndEarly={() => {
            if (detailData) {
              void handleEndEarly(detailData);
            }
          }}
          isEnding={detailData !== null && endingId === detailData.id}
        />
      </AppLayout>
    );
  }

  // Student / Regular User Layout
  const streakDays = overview?.current_streak_days ?? user?.current_streak_days ?? 0;
  const totalPoints = overview?.total_points ?? 0;

  const headerActions = (
    <div className="challenges-header-pills">
      <span className="challenges-pill challenges-pill--streak">
        <FlameIcon />
        <span>{streakDays}-Day Active Streak</span>
      </span>
      <span className="challenges-pill challenges-pill--points">
        <TrophyIcon size={16} />
        <span>{totalPoints} Points</span>
      </span>
    </div>
  );

  const filteredExploreChallenges = (overview?.explore_challenges ?? []).filter((challenge) =>
    activeTab === "all" ? true : challenge.filter_tag === activeTab,
  );

  const featuredBadges = (() => {
    const allBadges = overview?.badges ?? [];
    const pointBadges = allBadges.filter((b) => b.criteria_type === "points");
    return (pointBadges.length >= 3 ? pointBadges : allBadges).slice(0, 3);
  })();

  const milestone = overview?.next_badge_milestone;
  const trackMax = milestone?.track_max_points ?? 600;
  const trackFillPercent = Math.min(100, Math.max(0, (totalPoints / trackMax) * 100));

  const renderActiveChallengeCard = (challenge: UserChallengeItem) => {
    const spentNum = Number(challenge.spent_amount);
    const maxNum = Number(challenge.max_amount);
    const subtitle =
      maxNum === 0 && spentNum === 0
        ? `No ${challenge.category_name ? challenge.category_name.toLowerCase() : "target"} expenses logged yet. Keep going!`
        : `Spent ${formatRon(challenge.spent_amount)} / ${formatRon(challenge.max_amount)} RON limit.`;

    return (
      <article key={challenge.id} className="quest-card">
        <div className="quest-card__top">
          <span className="quest-card__icon">
            <ChallengeQuestIcon
              title={challenge.title}
              categoryName={challenge.category_name}
              tag={challenge.filter_tag}
            />
          </span>
          <div className="quest-card__heading">
            <h4 className="quest-card__title">{challenge.title}</h4>
            <p className="quest-card__meta">
              Active &bull; {challenge.remaining_days}{" "}
              {challenge.remaining_days === 1 ? "day" : "days"} left
            </p>
          </div>
        </div>

        <div className="quest-card__progress-row">
          <span>
            Day {challenge.elapsed_days} / {challenge.duration_days} completed
          </span>
          <strong className="quest-card__percent">
            {Math.round(challenge.progress_percentage)}%
          </strong>
        </div>

        <div className="quest-progress-bar" aria-hidden="true">
          <div
            className="quest-progress-bar__fill"
            style={{ width: `${Math.min(100, challenge.progress_percentage)}%` }}
          />
        </div>

        <p className="quest-card__note">{subtitle}</p>

        <div className="quest-card__reward">
          <TrophyIcon size={15} />
          <span>Reward: +{challenge.points_reward} Points</span>
        </div>
      </article>
    );
  };

  return (
    <AppLayout
      title="Challenges & Achievements"
      subtitle="Build healthy money habits through short quests and unlock badges."
      headerActions={headerActions}
    >
      <div className="challenges-page">
        {isLoading && (
          <div className="challenges-state-card" role="status">
            Loading your challenges, points, and badges...
          </div>
        )}

        {!isLoading && errorMessage && (
          <div className="challenges-state-card challenges-state-card--error" role="alert">
            <p>{errorMessage}</p>
            <button type="button" className="gamif-btn gamif-btn--primary" onClick={reloadData}>
              Retry
            </button>
          </div>
        )}

        {!isLoading && !errorMessage && overview && (
          <>
            {actionError && (
              <div className="challenges-inline-alert" role="alert">
                {actionError}
              </div>
            )}

            {/* Next Badge Unlock Milestone Track */}
            <section className="milestone-banner" aria-label="Next badge milestone">
              <h3 className="milestone-banner__title">
                {milestone && milestone.points_to_go > 0 && milestone.badge_name
                  ? `Next Badge Unlock: ${milestone.badge_name} at ${milestone.target_points} pts (${milestone.points_to_go} pts to go)`
                  : `All Points Milestones Unlocked (${totalPoints} pts)`}
              </h3>

              <div className="milestone-banner__subrow">
                <span>
                  Next unlock: {totalPoints} / {milestone?.target_points ?? 600} pts (
                  {Math.round(milestone?.progress_percentage ?? 100)}%)
                </span>
                <span>Milestone track: 0&ndash;{trackMax} pts</span>
              </div>

              <div
                className="milestone-track"
                role="progressbar"
                aria-valuenow={totalPoints}
                aria-valuemin={0}
                aria-valuemax={trackMax}
                aria-label="Points milestone track"
              >
                <div className="milestone-track__fill" style={{ width: `${trackFillPercent}%` }} />
              </div>

              <div className="milestone-markers">
                <div className="milestone-marker milestone-marker--bronze">
                  <strong>100 pts</strong>
                  <span>Bronze</span>
                </div>
                <div className="milestone-marker milestone-marker--silver">
                  <strong>300 pts</strong>
                  <span>Silver Saver</span>
                </div>
                <div className="milestone-marker milestone-marker--gold">
                  <strong>600 pts</strong>
                  <span>Gold</span>
                </div>
              </div>
            </section>

            {/* In Progress + Monthly Routine */}
            <section className="challenges-section" aria-label="In progress challenges">
              <div className="challenges-section__header">
                <h3 className="challenges-section__title">
                  In Progress ({overview.active_challenges.length}) + Monthly Routine
                </h3>
              </div>

              <div className="quests-grid">
                {overview.active_challenges.map(renderActiveChallengeCard)}

                <article className="quest-card quest-card--routine">
                  <div className="quest-card__top">
                    <span className="quest-card__icon">
                      <DocumentUploadIcon />
                    </span>
                    <div className="quest-card__heading">
                      <h4 className="quest-card__title">Monthly Budget Champion</h4>
                      <p className="quest-card__meta">Monthly Routine</p>
                    </div>
                  </div>

                  <p className="quest-card__routine-desc">
                    Keep total expenses under defined budgets and log at least 1 transaction.
                  </p>

                  <div className="quest-card__routine-status">
                    {!overview.monthly_routine.has_defined_budgets ? (
                      <span className="routine-chip routine-chip--muted">
                        Set at least 1 category budget to qualify
                      </span>
                    ) : overview.monthly_routine.is_within_budget &&
                      overview.monthly_routine.has_transactions_this_month ? (
                      <span className="routine-chip routine-chip--ok">
                        On track ({overview.monthly_routine.overall_budget_percentage}% used)
                      </span>
                    ) : overview.monthly_routine.is_within_budget ? (
                      <span className="routine-chip routine-chip--muted">
                        Within budget &bull; log 1 transaction this month
                      </span>
                    ) : (
                      <span className="routine-chip routine-chip--warn">
                        Budget exceeded ({overview.monthly_routine.overall_budget_percentage}% used)
                      </span>
                    )}
                  </div>

                  <div className="quest-card__reward">
                    <TrophyIcon size={15} />
                    <span>Reward: +{overview.monthly_routine.reward_points} Points (Monthly)</span>
                  </div>
                </article>
              </div>
            </section>

            {/* Explore New Challenges */}
            <section className="challenges-section" aria-label="Explore new challenges">
              <div className="challenges-section__header">
                <h3 className="challenges-section__title">Explore New Challenges</h3>

                <div className="catalog-tabs" role="tablist" aria-label="Filter challenges">
                  {CATALOG_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === tab.id}
                      className={`catalog-tab${activeTab === tab.id ? " catalog-tab--active" : ""}`}
                      onClick={() => setActiveTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredExploreChallenges.length === 0 ? (
                <div className="challenges-empty-box">
                  No new challenges available in this category right now. Check back soon!
                </div>
              ) : (
                <div className="catalog-grid">
                  {filteredExploreChallenges.map((challenge) => (
                    <article key={challenge.id} className="catalog-card">
                      <div className="catalog-card__header">
                        <div className="catalog-card__title-wrap">
                          <span className="catalog-card__icon">
                            <ChallengeQuestIcon
                              title={challenge.title}
                              categoryName={challenge.category_name}
                              tag={challenge.filter_tag}
                            />
                          </span>
                          <h4 className="catalog-card__title">{challenge.title}</h4>
                        </div>
                        <span className="catalog-card__tag">
                          {formatTagLabel(challenge.filter_tag)}
                        </span>
                      </div>

                      <p className="catalog-card__desc">
                        {challenge.description ||
                          `Stay under ${formatRon(challenge.max_amount)} RON for ${challenge.duration_days} days.`}
                      </p>

                      <div className="catalog-card__reward">
                        <TrophyIcon size={15} />
                        <span>Reward: +{challenge.points_reward} Points</span>
                      </div>

                      <button
                        type="button"
                        className="catalog-card__cta"
                        disabled={joiningId === challenge.id}
                        onClick={() => void handleJoinChallenge(challenge)}
                      >
                        {joiningId === challenge.id ? "Joining..." : "Join Challenge"}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Your Badges & Milestones */}
            <section className="badges-showcase" aria-label="Your badges and milestones">
              <div className="badges-showcase__header">
                <h3 className="challenges-section__title">Your Badges &amp; Milestones</h3>
                <button type="button" className="badges-showcase__link" onClick={openAllMilestones}>
                  View all milestones &rarr;
                </button>
              </div>

              <div className="badges-grid">
                {featuredBadges.map((badge) => {
                  const tierLabel = getTierDisplayName(badge);
                  const subtitle = badge.is_unlocked
                    ? `Unlocked at ${badge.criteria_value} pts`
                    : badge.current_value > 0
                      ? `${tierLabel} • ${badge.current_value} / ${badge.criteria_value} pts`
                      : `Unlocks at ${badge.criteria_value} pts`;

                  return (
                    <button
                      key={badge.id}
                      type="button"
                      className="badge-tile"
                      onClick={() => openBadgeDetail(badge)}
                    >
                      <span
                        className={`badge-tile__circle${
                          badge.is_unlocked ? " badge-tile__circle--unlocked" : ""
                        }`}
                      >
                        <RibbonIcon />
                        {!badge.is_unlocked && (
                          <span className="badge-tile__lock" aria-hidden="true">
                            <LockMiniIcon />
                          </span>
                        )}
                      </span>
                      <strong className="badge-tile__name">{badge.name}</strong>
                      <span className="badge-tile__sub">{subtitle}</span>
                      <span className="badge-tile__status">
                        {badge.is_unlocked
                          ? `Unlocked ${formatUnlockedDate(badge.awarded_at)}`
                          : "Locked"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>

      <MilestonesModal
        isOpen={isMilestonesOpen}
        badges={overview?.badges ?? []}
        totalPoints={totalPoints}
        selectedBadge={selectedBadge}
        onSelectBadge={setSelectedBadge}
        onClose={() => {
          setIsMilestonesOpen(false);
          setSelectedBadge(null);
        }}
      />
    </AppLayout>
  );
}
