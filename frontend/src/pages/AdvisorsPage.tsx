import { useCallback, useEffect, useMemo, useState } from "react";

import { AdvisorProfileModal } from "../components/advisors/AdvisorProfileModal";
import { BecomeAdvisorModal } from "../components/advisors/BecomeAdvisorModal";
import { EditAdvisorProfileModal } from "../components/advisors/EditAdvisorProfileModal";
import { MyPlansSection } from "../components/advisors/MyPlansSection";
import { AppLayout } from "../components/layout/AppLayout";
import { useAuth } from "../hooks/useAuth";
import {
  getMyAdvisorApplication,
  getMyAdvisorDashboard,
  listAdvisors,
  purchaseSavingPlanMock,
  replyToAdvisorReview,
  submitAdvisorApplication,
  submitAdvisorReview,
  updateMyAdvisorProfile,
} from "../services/advisorService";
import type {
  AdvisorApplication,
  AdvisorApplicationSubmitPayload,
  AdvisorCatalogItem,
  AdvisorProfileUpdatePayload,
  AdvisorReviewItem,
  StudentPlanEnrollmentItem,
} from "../types/advisor";
import {
  formatDateShort,
  formatPlanDuration,
  formatPrice,
  getEnrollmentTiming,
  getInitials,
} from "../utils/advisorPlan";
import "./AdvisorsPage.css";

type StudentTab = "explore" | "my-plans";
type AdvisorSortOption =
  "recommended" | "price-asc" | "price-desc" | "rating-desc" | "duration-asc";

function toApproxDays(advisor: AdvisorCatalogItem): number {
  const val = advisor.plan_duration_value ?? 30;
  return advisor.plan_duration_unit === "months" ? val * 30 : val;
}

function SearchIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function VerifiedSealIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label="Verified advisor"
    >
      <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function StarOutlineIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function ReplyArrowIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="9 14 4 9 9 4" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg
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
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  );
}

export function AdvisorsPage() {
  const { user } = useAuth();
  const isModeratorWorkspace = user?.role === "moderator";
  const isStandardUser = user?.role === "user";

  // Student marketplace state
  const [activeTab, setActiveTab] = useState<StudentTab>("explore");
  const [advisors, setAdvisors] = useState<AdvisorCatalogItem[]>([]);
  const [recentReviews, setRecentReviews] = useState<AdvisorReviewItem[]>([]);
  const [activeEnrollment, setActiveEnrollment] = useState<StudentPlanEnrollmentItem | null>(null);
  const [enrollmentHistory, setEnrollmentHistory] = useState<StudentPlanEnrollmentItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSpecialization, setSelectedSpecialization] = useState<string>("all");
  const [sortBy, setSortBy] = useState<AdvisorSortOption>("recommended");
  const [selectedAdvisorId, setSelectedAdvisorId] = useState<number | null>(null);
  const [myApplication, setMyApplication] = useState<AdvisorApplication | null>(null);
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);

  // Moderator workspace state
  const [myProfile, setMyProfile] = useState<AdvisorCatalogItem | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [replyingReviewId, setReplyingReviewId] = useState<number | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [replyError, setReplyError] = useState<string | null>(null);
  const [isSendingReply, setIsSendingReply] = useState(false);

  // Shared loading / feedback state
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const loadMarketplace = useCallback(
    async (search: string) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const [response, application] = await Promise.all([
          listAdvisors(search),
          isStandardUser ? getMyAdvisorApplication().catch(() => null) : Promise.resolve(null),
        ]);
        setAdvisors(response.advisors);
        setRecentReviews(response.recent_reviews);
        setActiveEnrollment(response.active_enrollment ?? null);
        setEnrollmentHistory(response.enrollment_history ?? []);
        setMyApplication(application);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Failed to load financial advisors.");
      } finally {
        setIsLoading(false);
      }
    },
    [isStandardUser],
  );

  const loadModeratorDashboard = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await getMyAdvisorDashboard();
      setMyProfile(response.profile);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load your advisor listing.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isModeratorWorkspace) {
      const timer = window.setTimeout(() => {
        void loadModeratorDashboard();
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      void loadMarketplace(searchQuery);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [isModeratorWorkspace, loadMarketplace, loadModeratorDashboard, searchQuery]);

  const selectedAdvisor =
    selectedAdvisorId !== null
      ? (advisors.find((item) => item.user_id === selectedAdvisorId) ?? null)
      : null;

  const specializations = useMemo(() => {
    const unique = new Set<string>();
    for (const item of advisors) {
      if (item.specialization && item.specialization.trim()) {
        unique.add(item.specialization.trim());
      }
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [advisors]);

  const displayedAdvisors = useMemo(() => {
    const filtered =
      selectedSpecialization === "all"
        ? advisors
        : advisors.filter((item) => (item.specialization ?? "").trim() === selectedSpecialization);

    if (sortBy === "recommended") {
      return filtered;
    }

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case "price-asc":
          return a.consultation_price - b.consultation_price;
        case "price-desc":
          return b.consultation_price - a.consultation_price;
        case "rating-desc":
          return (b.average_rating ?? 0) - (a.average_rating ?? 0);
        case "duration-asc":
          return toApproxDays(a) - toApproxDays(b);
        default:
          return 0;
      }
    });
    return sorted;
  }, [advisors, selectedSpecialization, sortBy]);

  const handleBuyPlan = async (advisorId: number, message?: string) => {
    await purchaseSavingPlanMock(advisorId, message);
    await loadMarketplace(searchQuery);
  };

  const handleSubmitReview = async (advisorId: number, rating: number, comment: string) => {
    await submitAdvisorReview(advisorId, { rating, comment });
    await loadMarketplace(searchQuery);
  };

  const handleSaveProfile = async (payload: AdvisorProfileUpdatePayload) => {
    const response = await updateMyAdvisorProfile(payload);
    setMyProfile(response.profile);
    setStatusNotice("Your public advisor profile and saving plan have been updated.");
  };

  const handleOpenReply = (review: AdvisorReviewItem) => {
    setReplyingReviewId(review.id);
    setReplyDraft(review.advisor_reply ?? "");
    setReplyError(null);
  };

  const handleSendReply = async (consultationId: number) => {
    const trimmed = replyDraft.trim();
    if (trimmed.length < 2) {
      setReplyError("Please enter a reply of at least 2 characters.");
      return;
    }
    setReplyError(null);
    setIsSendingReply(true);
    try {
      await replyToAdvisorReview(consultationId, trimmed);
      await loadModeratorDashboard();
      setReplyingReviewId(null);
      setReplyDraft("");
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : "Failed to send reply.");
    } finally {
      setIsSendingReply(false);
    }
  };

  if (isModeratorWorkspace) {
    const listingStatus = (() => {
      if (!myProfile) {
        return { label: "Loading...", tone: "muted" };
      }
      if (!myProfile.is_verified) {
        return { label: "Pending Admin Verification", tone: "pending" };
      }
      if (!myProfile.is_listed) {
        return { label: "Hidden from Marketplace", tone: "muted" };
      }
      return { label: "Live & Accepting Students", tone: "live" };
    })();

    return (
      <AppLayout
        title="Financial Advisors"
        subtitle="Manage your public profile, saving plan, and student feedback."
      >
        <div className="advisors-page">
          {errorMessage && (
            <div className="advisors-banner advisors-banner--error" role="alert">
              {errorMessage}
            </div>
          )}
          {statusNotice && (
            <div className="advisors-banner advisors-banner--success" role="status">
              {statusNotice}
            </div>
          )}

          {isLoading || !myProfile ? (
            <div className="advisors-empty-state">Loading your advisor workspace...</div>
          ) : (
            <>
              <section
                className="mod-listing-card"
                aria-label="Your public listing and active plan"
              >
                <div className="mod-listing-card__header">
                  <h3 className="mod-listing-card__title">Your Public Listing &amp; Active Plan</h3>
                  <div className="mod-listing-card__actions">
                    <span
                      className={`mod-status-pill mod-status-pill--${listingStatus.tone}`}
                      role="status"
                    >
                      <span className="mod-status-pill__dot" aria-hidden="true" />
                      <span>{listingStatus.label}</span>
                    </span>
                    <button
                      type="button"
                      className="advisors-btn advisors-btn--primary"
                      onClick={() => setIsEditModalOpen(true)}
                    >
                      Edit Profile &amp; Pricing
                    </button>
                  </div>
                </div>

                <div className="mod-listing-card__body">
                  <div className="mod-identity">
                    <span className="advisor-avatar advisor-avatar--md" aria-hidden="true">
                      {getInitials(myProfile.display_name)}
                    </span>
                    <div className="mod-identity__meta">
                      <h4 className="mod-identity__name">{myProfile.display_name}</h4>
                      <p className="mod-identity__headline">
                        {myProfile.headline || "Certified Financial Planner"}
                      </p>
                      <p className="mod-identity__credentials">
                        {myProfile.specialization || "Student Budgeting & Cost Cutting"}
                      </p>
                      <div className="advisor-stats-pill advisor-stats-pill--compact">
                        <StarOutlineIcon />
                        <span>
                          {myProfile.average_rating !== null && myProfile.reviews_count > 0
                            ? `${myProfile.average_rating.toFixed(1)} (${
                                myProfile.reviews_count
                              } student ${myProfile.reviews_count === 1 ? "review" : "reviews"})`
                            : "No student reviews yet"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mod-plan-summary">
                    <span className="mod-plan-summary__eyebrow">CURRENT ACTIVE PLAN</span>
                    <p className="mod-plan-summary__title">
                      {myProfile.plan_title} &bull;{" "}
                      {formatPrice(myProfile.consultation_price, myProfile.currency)}
                    </p>
                    <p className="mod-plan-summary__caption">
                      {formatPlanDuration(
                        myProfile.plan_duration_value,
                        myProfile.plan_duration_unit,
                      )}{" "}
                      plan &bull;{" "}
                      {myProfile.is_listed
                        ? "Published in the student marketplace"
                        : "Hidden from the student marketplace"}
                    </p>
                  </div>

                  <div className="mod-metrics">
                    <div className="mod-metric">
                      <span className="mod-metric__value">{myProfile.active_mentees_count}</span>
                      <span className="mod-metric__label">Active Mentees</span>
                    </div>
                    <div className="mod-metric">
                      <span className="mod-metric__value">{myProfile.completed_plans_count}</span>
                      <span className="mod-metric__label">Completed Plans</span>
                    </div>
                  </div>
                </div>
              </section>

              <section className="mod-reviews-section" aria-label="Student feedback and ratings">
                <span className="mod-reviews-section__eyebrow">RECENT REVIEWS ON YOUR PLAN</span>
                <h3 className="mod-reviews-section__heading">
                  Student Feedback &amp; Ratings ({myProfile.reviews_count} Total)
                </h3>

                {myProfile.reviews.length === 0 ? (
                  <div className="advisors-empty-state">
                    You have not received any student reviews yet. Reviews appear here after
                    students enroll in your saving plan.
                  </div>
                ) : (
                  <div className="mod-reviews-grid">
                    {myProfile.reviews.map((review) => {
                      const isReplying = replyingReviewId === review.id;
                      return (
                        <article key={review.id} className="mod-review-card">
                          <div className="advisor-review-card__top">
                            <strong>{review.student_name}</strong>
                            <span className="advisor-review-card__rating">
                              <StarOutlineIcon />
                              <span>{review.rating.toFixed(1)}</span>
                            </span>
                          </div>
                          <p className="advisor-review-card__comment">{review.comment}</p>

                          {review.advisor_reply && !isReplying && (
                            <div className="advisor-review-card__reply">
                              <strong>Your reply:</strong> {review.advisor_reply}
                            </div>
                          )}

                          {isReplying ? (
                            <div className="mod-reply-box">
                              <textarea
                                rows={2}
                                aria-label={`Reply to ${review.student_name}`}
                                value={replyDraft}
                                onChange={(event) => setReplyDraft(event.target.value)}
                                placeholder="Write a helpful response to this student..."
                              />
                              {replyError && (
                                <p className="advisors-field-error" role="alert">
                                  {replyError}
                                </p>
                              )}
                              <div className="mod-reply-box__actions">
                                <button
                                  type="button"
                                  className="advisors-btn advisors-btn--outline advisors-btn--sm"
                                  onClick={() => {
                                    setReplyingReviewId(null);
                                    setReplyError(null);
                                  }}
                                  disabled={isSendingReply}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  className="advisors-btn advisors-btn--primary advisors-btn--sm"
                                  onClick={() => void handleSendReply(review.id)}
                                  disabled={isSendingReply}
                                >
                                  {isSendingReply ? "Sending..." : "Post Reply"}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="mod-reply-trigger"
                              onClick={() => handleOpenReply(review)}
                            >
                              <ReplyArrowIcon />
                              <span>{review.advisor_reply ? "Edit reply" : "Reply to review"}</span>
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {isEditModalOpen && (
                <EditAdvisorProfileModal
                  isOpen={isEditModalOpen}
                  profile={myProfile}
                  onClose={() => setIsEditModalOpen(false)}
                  onSave={handleSaveProfile}
                />
              )}
            </>
          )}
        </div>
      </AppLayout>
    );
  }

  const activeBannerTiming = activeEnrollment
    ? getEnrollmentTiming(activeEnrollment.starts_at, activeEnrollment.ends_at)
    : null;

  const handleSubmitAdvisorApplication = async (payload: AdvisorApplicationSubmitPayload) => {
    const saved = await submitAdvisorApplication(payload);
    setMyApplication(saved);
    setIsApplyModalOpen(false);
  };

  const studentHeaderActions =
    user?.role === "user" ? (
      <button
        type="button"
        className={`advisors-btn ${
          myApplication?.verification_status === "pending"
            ? "advisors-btn--outline"
            : "advisors-btn--primary"
        }`}
        onClick={() => setIsApplyModalOpen(true)}
      >
        {myApplication?.verification_status === "pending"
          ? "Advisor Application Pending"
          : myApplication?.verification_status === "rejected"
            ? "Reapply as Advisor"
            : "Become an Advisor"}
      </button>
    ) : undefined;

  return (
    <AppLayout
      title="Financial Advisors & Saving Plans"
      subtitle="Get expert guidance, personalized saving blueprints, and track your active plan."
      headerActions={studentHeaderActions}
    >
      <div className="advisors-page">
        <div className="advisors-tabs" role="tablist" aria-label="Financial advisors views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "explore"}
            className={`advisors-tab${activeTab === "explore" ? " advisors-tab--active" : ""}`}
            onClick={() => setActiveTab("explore")}
          >
            Explore Advisors
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "my-plans"}
            className={`advisors-tab${activeTab === "my-plans" ? " advisors-tab--active" : ""}`}
            onClick={() => setActiveTab("my-plans")}
          >
            <span>My Plan &amp; History</span>
            {activeEnrollment ? (
              <span className="advisors-tab__badge advisors-tab__badge--active">1 Active</span>
            ) : enrollmentHistory.length > 0 ? (
              <span className="advisors-tab__badge">{enrollmentHistory.length}</span>
            ) : null}
          </button>
        </div>

        {errorMessage && (
          <div className="advisors-banner advisors-banner--error" role="alert">
            {errorMessage}
          </div>
        )}

        {activeTab === "my-plans" ? (
          isLoading ? (
            <div className="advisors-empty-state">Loading your plan enrollments...</div>
          ) : (
            <MyPlansSection
              activeEnrollment={activeEnrollment}
              history={enrollmentHistory}
              onExploreAdvisors={() => setActiveTab("explore")}
              onOpenAdvisor={(advisorId) => setSelectedAdvisorId(advisorId)}
              onSubmitReview={handleSubmitReview}
            />
          )
        ) : (
          <>
            {activeEnrollment && activeBannerTiming && (
              <section
                className="advisors-active-banner"
                aria-label="Current active enrollment summary"
              >
                <div className="advisors-active-banner__info">
                  <span className="advisors-active-banner__eyebrow">CURRENTLY ENROLLED</span>
                  <p className="advisors-active-banner__text">
                    <strong>{activeEnrollment.plan_title}</strong> with{" "}
                    <strong>{activeEnrollment.advisor_name}</strong> &bull;{" "}
                    {activeBannerTiming.remainingLabel} (ends{" "}
                    {formatDateShort(activeEnrollment.ends_at)})
                  </p>
                </div>
                <button
                  type="button"
                  className="advisors-btn advisors-btn--outline advisors-btn--sm"
                  onClick={() => setActiveTab("my-plans")}
                >
                  View My Active Plan
                </button>
              </section>
            )}

            <div className="advisors-controls-row">
              <div className="advisors-search-wrap advisors-search-wrap--grow">
                <span className="advisors-search-icon">
                  <SearchIcon />
                </span>
                <input
                  type="search"
                  className="advisors-search-input"
                  aria-label="Search advisor or topic"
                  placeholder="Search advisor or topic..."
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                />
              </div>

              <div className="advisors-filters">
                <select
                  className="advisors-filter-select"
                  aria-label="Filter by specialization"
                  value={selectedSpecialization}
                  onChange={(event) => setSelectedSpecialization(event.target.value)}
                >
                  <option value="all">All specializations</option>
                  {specializations.map((spec) => (
                    <option key={spec} value={spec}>
                      {spec}
                    </option>
                  ))}
                </select>

                <select
                  className="advisors-filter-select"
                  aria-label="Sort advisors"
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value as AdvisorSortOption)}
                >
                  <option value="recommended">Sort: Recommended</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                  <option value="rating-desc">Highest Rated</option>
                  <option value="duration-asc">Shortest Duration</option>
                </select>
              </div>
            </div>

            <section className="advisors-how-it-works" aria-label="How it works">
              <strong className="advisors-how-it-works__title">How it works</strong>
              <div className="advisors-how-it-works__steps">
                <span>1. Browse verified advisors</span>
                <span className="advisors-how-it-works__arrow">
                  <ArrowRightIcon />
                </span>
                <span>2. Enroll in one active plan for its set period</span>
                <span className="advisors-how-it-works__arrow">
                  <ArrowRightIcon />
                </span>
                <span>3. Track progress in My Plan &amp; History &amp; leave a review.</span>
              </div>
            </section>

            {isLoading ? (
              <div className="advisors-empty-state">Loading verified financial advisors...</div>
            ) : displayedAdvisors.length === 0 ? (
              <div className="advisors-empty-state">
                No verified advisors match your search. Try a different topic or clear the filters.
              </div>
            ) : (
              <section className="advisors-grid" aria-label="Verified financial advisors">
                {displayedAdvisors.map((advisor) => {
                  const priceLabel = formatPrice(advisor.consultation_price, advisor.currency);
                  const durationLabel = formatPlanDuration(
                    advisor.plan_duration_value,
                    advisor.plan_duration_unit,
                  );
                  const isEnrolledWithAdvisor =
                    Boolean(advisor.is_active_client) ||
                    activeEnrollment?.advisor_id === advisor.user_id;

                  return (
                    <article
                      key={advisor.user_id}
                      className={`advisor-card${isEnrolledWithAdvisor ? " advisor-card--enrolled" : ""}`}
                    >
                      <div className="advisor-card__header">
                        <span className="advisor-avatar" aria-hidden="true">
                          {getInitials(advisor.display_name)}
                        </span>
                        <div className="advisor-card__identity">
                          <div className="advisor-name-row">
                            <h3 className="advisor-card__name">{advisor.display_name}</h3>
                            {advisor.is_verified && (
                              <span
                                className="advisor-verified-icon"
                                title="Verified financial advisor"
                              >
                                <VerifiedSealIcon />
                              </span>
                            )}
                            {isEnrolledWithAdvisor && (
                              <span className="advisor-card__active-pill">Active Plan</span>
                            )}
                          </div>
                          <p className="advisor-card__rating">
                            <StarOutlineIcon />
                            <span>
                              {advisor.average_rating !== null && advisor.reviews_count > 0
                                ? `${advisor.average_rating.toFixed(1)} (${advisor.reviews_count} ${
                                    advisor.reviews_count === 1 ? "review" : "reviews"
                                  })`
                                : "Verified Advisor"}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="advisor-card__spec">
                        <span className="advisor-card__label">Specialization</span>
                        <p className="advisor-card__spec-value">
                          {advisor.specialization || "Personal Budgeting & Saving"}
                        </p>
                      </div>

                      <div className="advisor-card__plan-box">
                        <div className="advisor-card__plan-top">
                          <span className="advisor-card__label">Personalized saving plan</span>
                          <span className="advisor-card__duration-badge">{durationLabel}</span>
                        </div>
                        <p className="advisor-card__plan-title">{advisor.plan_title}</p>
                        <p className="advisor-card__plan-price">
                          {priceLabel}{" "}
                          <span className="advisor-card__plan-period">/ {durationLabel}</span>
                        </p>
                      </div>

                      <button
                        type="button"
                        className={`advisors-btn advisors-btn--full ${
                          isEnrolledWithAdvisor ? "advisors-btn--outline" : "advisors-btn--primary"
                        }`}
                        onClick={() => setSelectedAdvisorId(advisor.user_id)}
                      >
                        {isEnrolledWithAdvisor
                          ? "View Active Plan"
                          : activeEnrollment
                            ? "View Profile"
                            : "View Profile & Buy Plan"}
                      </button>
                    </article>
                  );
                })}
              </section>
            )}

            {recentReviews.length > 0 && (
              <section className="advisors-recent-reviews" aria-label="Recent student reviews">
                <h3 className="advisors-recent-reviews__title">Recent Student Reviews</h3>
                <div className="advisors-recent-reviews__grid">
                  {recentReviews.slice(0, 4).map((review) => (
                    <article key={review.id} className="recent-review-card">
                      <strong className="recent-review-card__author">{review.student_name}</strong>
                      <p className="recent-review-card__body">
                        <span className="recent-review-card__star">
                          <StarOutlineIcon />
                        </span>
                        <span>
                          {review.rating.toFixed(1)} - {review.comment}
                        </span>
                      </p>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        <AdvisorProfileModal
          key={selectedAdvisor?.user_id ?? "closed"}
          advisor={selectedAdvisor}
          activeEnrollment={activeEnrollment}
          onClose={() => setSelectedAdvisorId(null)}
          onBuyPlan={handleBuyPlan}
          onSubmitReview={handleSubmitReview}
          onGoToMyPlan={() => setActiveTab("my-plans")}
        />

        {user?.role === "user" && isApplyModalOpen && (
          <BecomeAdvisorModal
            key={myApplication?.verification_status ?? "new"}
            isOpen={isApplyModalOpen}
            existingApplication={myApplication}
            onClose={() => setIsApplyModalOpen(false)}
            onSubmit={handleSubmitAdvisorApplication}
          />
        )}
      </div>
    </AppLayout>
  );
}
