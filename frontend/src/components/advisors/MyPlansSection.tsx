import { useState } from "react";

import type { StudentPlanEnrollmentItem } from "../../types/advisor";
import {
  formatDateShort,
  formatPlanDuration,
  formatPrice,
  getEnrollmentTiming,
  getInitials,
} from "../../utils/advisorPlan";

export interface MyPlansSectionProps {
  activeEnrollment: StudentPlanEnrollmentItem | null;
  history: StudentPlanEnrollmentItem[];
  onExploreAdvisors: () => void;
  onOpenAdvisor: (advisorId: number) => void;
  onSubmitReview: (advisorId: number, rating: number, comment: string) => Promise<void>;
}

function CheckIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function formatStatusLabel(status: StudentPlanEnrollmentItem["status"], isActive: boolean): string {
  if (isActive) {
    return "Active";
  }
  switch (status) {
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
    case "rejected":
      return "Rejected";
    case "awaiting_payment":
      return "Awaiting Payment";
    case "pending":
      return "Pending";
    default:
      return "Confirmed";
  }
}

interface InlineReviewFormProps {
  idPrefix: string;
  rating: number;
  comment: string;
  error: string | null;
  isSubmitting: boolean;
  compact?: boolean;
  onRatingChange: (value: number) => void;
  onCommentChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: (event: React.FormEvent) => void;
}

function InlineReviewForm({
  idPrefix,
  rating,
  comment,
  error,
  isSubmitting,
  compact = false,
  onRatingChange,
  onCommentChange,
  onCancel,
  onSubmit,
}: InlineReviewFormProps) {
  return (
    <form className="advisor-review-form" onSubmit={onSubmit}>
      <div className="advisor-review-form__row">
        <label htmlFor={`${idPrefix}-rating`}>Rating</label>
        <select
          id={`${idPrefix}-rating`}
          value={rating}
          onChange={(event) => onRatingChange(Number(event.target.value))}
        >
          <option value={5}>5.0 — Excellent</option>
          <option value={4.5}>4.5 — Very Good</option>
          <option value={4}>4.0 — Good</option>
          <option value={3.5}>3.5 — Helpful</option>
          <option value={3}>3.0 — Average</option>
          <option value={2}>2.0 — Needs Improvement</option>
          <option value={1}>1.0 — Poor</option>
        </select>
      </div>
      <label htmlFor={`${idPrefix}-comment`} className="advisor-review-form__label">
        Your feedback
      </label>
      <textarea
        id={`${idPrefix}-comment`}
        rows={compact ? 2 : 3}
        value={comment}
        onChange={(event) => onCommentChange(event.target.value)}
        placeholder="Share how this saving plan helped you..."
      />
      {error && (
        <p className="advisors-field-error" role="alert">
          {error}
        </p>
      )}
      <div className="advisor-review-form__actions">
        <button
          type="button"
          className={`advisors-btn advisors-btn--outline${compact ? " advisors-btn--sm" : ""}`}
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </button>
        <button
          type="submit"
          className={`advisors-btn advisors-btn--primary${compact ? " advisors-btn--sm" : ""}`}
          disabled={isSubmitting}
        >
          {isSubmitting ? "Saving..." : "Publish Review"}
        </button>
      </div>
    </form>
  );
}

export function MyPlansSection({
  activeEnrollment,
  history,
  onExploreAdvisors,
  onOpenAdvisor,
  onSubmitReview,
}: MyPlansSectionProps) {
  const [reviewingConsultationId, setReviewingConsultationId] = useState<number | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  const openInlineReview = (item: StudentPlanEnrollmentItem) => {
    setReviewingConsultationId(item.consultation_id);
    setRating(item.review_rating ?? 5);
    setComment(item.review_comment ?? "");
    setReviewError(null);
  };

  const handleSaveInlineReview = async (
    event: React.FormEvent,
    item: StudentPlanEnrollmentItem,
  ) => {
    event.preventDefault();
    const trimmed = comment.trim();
    if (trimmed.length < 5) {
      setReviewError("Please write at least 5 characters for your review.");
      return;
    }
    setReviewError(null);
    setIsSubmittingReview(true);
    try {
      await onSubmitReview(item.advisor_id, rating, trimmed);
      setReviewingConsultationId(null);
      setComment("");
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Failed to save review.");
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const activeTiming = activeEnrollment
    ? getEnrollmentTiming(activeEnrollment.starts_at, activeEnrollment.ends_at)
    : null;

  return (
    <div className="my-plans-workspace">
      <section className="my-active-plan-section" aria-label="Current active plan">
        <div className="my-plans-section-header">
          <div>
            <span className="my-plans-eyebrow">CURRENT ENROLLMENT</span>
            <h3 className="my-plans-heading">Your Active Saving Plan</h3>
          </div>
        </div>

        {activeEnrollment && activeTiming ? (
          <article className="active-plan-card">
            <div className="active-plan-card__top">
              <div className="active-plan-card__advisor">
                <span className="advisor-avatar advisor-avatar--md" aria-hidden="true">
                  {getInitials(activeEnrollment.advisor_name)}
                </span>
                <div>
                  <span className="active-plan-status-pill">
                    <span className="active-plan-status-pill__dot" aria-hidden="true" />
                    Active &bull; {activeTiming.remainingLabel}
                  </span>
                  <h4 className="active-plan-card__title">{activeEnrollment.plan_title}</h4>
                  <p className="active-plan-card__advisor-meta">
                    with <strong>{activeEnrollment.advisor_name}</strong>
                    {activeEnrollment.advisor_specialization
                      ? ` • ${activeEnrollment.advisor_specialization}`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="active-plan-card__price-meta">
                <span className="active-plan-card__price">
                  {formatPrice(activeEnrollment.price, activeEnrollment.currency)}
                </span>
                <span className="active-plan-card__duration">
                  {formatPlanDuration(
                    activeEnrollment.duration_value,
                    activeEnrollment.duration_unit,
                  )}
                </span>
              </div>
            </div>

            <div className="active-plan-timeline">
              <div className="active-plan-timeline__dates">
                <span>
                  Started: <strong>{formatDateShort(activeEnrollment.starts_at)}</strong>
                </span>
                <span>
                  Ends: <strong>{formatDateShort(activeEnrollment.ends_at)}</strong>
                </span>
              </div>
              <div
                className="active-plan-progress-track"
                role="progressbar"
                aria-valuenow={activeTiming.progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Active plan period progress"
              >
                <div
                  className="active-plan-progress-fill"
                  style={{ width: `${activeTiming.progressPct}%` }}
                />
              </div>
            </div>

            <div className="active-plan-details-grid">
              <div className="active-plan-detail-box">
                <h5>What&apos;s Included</h5>
                {activeEnrollment.plan_highlights.length > 0 ? (
                  <ul className="advisor-plan-detail__list">
                    {activeEnrollment.plan_highlights.map((highlight, idx) => (
                      <li key={`${activeEnrollment.consultation_id}-hl-${idx}`}>
                        <span className="advisor-check-icon">
                          <CheckIcon />
                        </span>
                        <span>{highlight}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="active-plan-muted">No highlights listed.</p>
                )}
              </div>

              <div className="active-plan-detail-box">
                <h5>Advisor Contact &amp; Notes</h5>
                {activeEnrollment.advisor_contact && (
                  <p className="active-plan-contact">
                    Direct contact: <strong>{activeEnrollment.advisor_contact}</strong>
                  </p>
                )}
                {activeEnrollment.user_message && (
                  <p className="active-plan-note">
                    <span>Your goal:</span> {activeEnrollment.user_message}
                  </p>
                )}
                {activeEnrollment.payment && (
                  <p className="active-plan-payment-meta">
                    Paid{" "}
                    {formatPrice(
                      activeEnrollment.payment.amount,
                      activeEnrollment.payment.currency,
                    )}{" "}
                    on {formatDateShort(activeEnrollment.payment.paid_at)} (
                    {activeEnrollment.payment.provider})
                  </p>
                )}
              </div>
            </div>

            <div className="active-plan-card__actions">
              <button
                type="button"
                className="advisors-btn advisors-btn--outline"
                onClick={() => onOpenAdvisor(activeEnrollment.advisor_id)}
              >
                View Advisor Profile
              </button>
              <button
                type="button"
                className="advisors-btn advisors-btn--primary"
                onClick={() => openInlineReview(activeEnrollment)}
              >
                {activeEnrollment.has_reviewed ? "Update Your Review" : "Write a Review"}
              </button>
            </div>

            {reviewingConsultationId === activeEnrollment.consultation_id && (
              <InlineReviewForm
                idPrefix="active-plan-review"
                rating={rating}
                comment={comment}
                error={reviewError}
                isSubmitting={isSubmittingReview}
                onRatingChange={setRating}
                onCommentChange={setComment}
                onCancel={() => setReviewingConsultationId(null)}
                onSubmit={(e) => void handleSaveInlineReview(e, activeEnrollment)}
              />
            )}
          </article>
        ) : (
          <div className="active-plan-empty">
            <p className="active-plan-empty__title">No active saving plan right now</p>
            <p className="active-plan-empty__subtitle">
              You can enroll in one saving plan at a time. Browse verified financial advisors to
              start a new guided period.
            </p>
            <button
              type="button"
              className="advisors-btn advisors-btn--primary"
              onClick={onExploreAdvisors}
            >
              Explore Financial Advisors
            </button>
          </div>
        )}
      </section>

      <section className="my-plan-history-section" aria-label="Plan and payment history">
        <div className="my-plans-section-header">
          <div>
            <span className="my-plans-eyebrow">PAST ENROLLMENTS &amp; RECEIPTS</span>
            <h3 className="my-plans-heading">Plan History ({history.length})</h3>
          </div>
        </div>

        {history.length === 0 ? (
          <div className="advisors-empty-state">
            Your completed or past advisor plans will appear here once a plan period finishes.
          </div>
        ) : (
          <div className="plan-history-list">
            {history.map((item) => {
              const statusLabel = formatStatusLabel(item.status, item.is_active);
              const canReviewItem = item.status === "completed";
              const isReviewingThis = reviewingConsultationId === item.consultation_id;

              return (
                <article key={item.consultation_id} className="plan-history-card">
                  <div className="plan-history-card__main">
                    <div className="plan-history-card__header">
                      <div>
                        <div className="plan-history-card__title-row">
                          <h4 className="plan-history-card__title">{item.plan_title}</h4>
                          <span
                            className={`plan-history-status plan-history-status--${item.status}`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p className="plan-history-card__advisor">
                          {item.advisor_name}
                          {item.advisor_specialization ? ` • ${item.advisor_specialization}` : ""}
                        </p>
                      </div>

                      <div className="plan-history-card__amount">
                        <strong>{formatPrice(item.price, item.currency)}</strong>
                        <span>{formatPlanDuration(item.duration_value, item.duration_unit)}</span>
                      </div>
                    </div>

                    <div className="plan-history-card__meta">
                      <span>
                        Period:{" "}
                        <strong>
                          {formatDateShort(item.starts_at || item.created_at)} &ndash;{" "}
                          {formatDateShort(item.ends_at || item.completed_at)}
                        </strong>
                      </span>
                      {item.payment && (
                        <span>
                          Payment: <strong>{item.payment.status}</strong> ({item.payment.provider})
                        </span>
                      )}
                      {item.advisor_contact && (
                        <span>
                          Contact: <strong>{item.advisor_contact}</strong>
                        </span>
                      )}
                    </div>

                    {item.has_reviewed && item.review_comment && (
                      <div className="plan-history-card__review">
                        <strong>Your review ({item.review_rating?.toFixed(1) ?? "5.0"}):</strong>{" "}
                        {item.review_comment}
                      </div>
                    )}
                  </div>

                  <div className="plan-history-card__actions">
                    {canReviewItem && (
                      <button
                        type="button"
                        className="advisors-btn advisors-btn--outline advisors-btn--sm"
                        onClick={() => openInlineReview(item)}
                      >
                        {item.has_reviewed ? "Edit Review" : "Write Review"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="advisors-btn advisors-btn--outline advisors-btn--sm"
                      onClick={() => onOpenAdvisor(item.advisor_id)}
                    >
                      {activeEnrollment ? "View Advisor" : "View / Re-enroll"}
                    </button>
                  </div>

                  {isReviewingThis && (
                    <InlineReviewForm
                      idPrefix={`history-${item.consultation_id}`}
                      rating={rating}
                      comment={comment}
                      error={reviewError}
                      isSubmitting={isSubmittingReview}
                      compact
                      onRatingChange={setRating}
                      onCommentChange={setComment}
                      onCancel={() => setReviewingConsultationId(null)}
                      onSubmit={(e) => void handleSaveInlineReview(e, item)}
                    />
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
