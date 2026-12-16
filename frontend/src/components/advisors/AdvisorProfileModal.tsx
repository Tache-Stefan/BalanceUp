import { useEffect, useState } from "react";

import "../../pages/ArticlesPage.css";
import { listArticles } from "../../services/articleService";
import type { AdvisorCatalogItem, StudentPlanEnrollmentItem } from "../../types/advisor";
import type { ArticleItem } from "../../types/article";
import {
  computeEstimatedEndDate,
  formatDateShort,
  formatPlanDuration,
  formatPrice,
  getEnrollmentTiming,
  getInitials,
} from "../../utils/advisorPlan";
import { ArticleReaderModal } from "../articles/ArticleReaderModal";

export interface AdvisorProfileModalProps {
  advisor: AdvisorCatalogItem | null;
  activeEnrollment: StudentPlanEnrollmentItem | null;
  onClose: () => void;
  onBuyPlan: (advisorId: number, message?: string) => Promise<void>;
  onSubmitReview: (advisorId: number, rating: number, comment: string) => Promise<void>;
  onGoToMyPlan: () => void;
}

function VerifiedSealIcon() {
  return (
    <svg
      width="20"
      height="20"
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

export function AdvisorProfileModal({
  advisor,
  activeEnrollment,
  onClose,
  onBuyPlan,
  onSubmitReview,
  onGoToMyPlan,
}: AdvisorProfileModalProps) {
  const [checkoutStep, setCheckoutStep] = useState<"details" | "summary">("details");
  const [enrollmentNote, setEnrollmentNote] = useState("");
  const [isBuying, setIsBuying] = useState(false);
  const [buyNotice, setBuyNotice] = useState<string | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);

  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [rating, setRating] = useState<number>(5.0);
  const [comment, setComment] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  const [articlesState, setArticlesState] = useState<{
    advisorId: number | null;
    items: ArticleItem[];
    error: string | null;
  }>({ advisorId: null, items: [], error: null });
  const [selectedArticle, setSelectedArticle] = useState<ArticleItem | null>(null);

  useEffect(() => {
    if (!advisor) {
      return;
    }

    let cancelled = false;
    const advisorId = advisor.user_id;

    listArticles({ author_id: advisorId, status: "published" })
      .then((response) => {
        if (!cancelled) {
          setArticlesState({
            advisorId,
            items: response.items ?? [],
            error: null,
          });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setArticlesState({
            advisorId,
            items: [],
            error: error instanceof Error ? error.message : "Failed to load advisor articles.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [advisor]);

  const isLoadingArticles = advisor !== null && articlesState.advisorId !== advisor.user_id;
  const articles =
    advisor && articlesState.advisorId === advisor.user_id ? articlesState.items : [];
  const articlesError =
    advisor && articlesState.advisorId === advisor.user_id ? articlesState.error : null;

  useEffect(() => {
    if (!advisor) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBuying && !isSubmittingReview && !selectedArticle) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [advisor, isBuying, isSubmittingReview, selectedArticle, onClose]);

  if (!advisor) {
    return null;
  }

  const priceLabel = formatPrice(advisor.consultation_price, advisor.currency);
  const durationLabel = formatPlanDuration(advisor.plan_duration_value, advisor.plan_duration_unit);

  const isEnrolledHere =
    Boolean(advisor.is_active_client) || activeEnrollment?.advisor_id === advisor.user_id;
  const hasOtherActivePlan =
    activeEnrollment !== null && activeEnrollment.advisor_id !== advisor.user_id;

  const estimatedStart = new Date();
  const estimatedEnd = computeEstimatedEndDate(
    estimatedStart,
    advisor.plan_duration_value,
    advisor.plan_duration_unit,
  );

  const activeTiming =
    isEnrolledHere && activeEnrollment
      ? getEnrollmentTiming(activeEnrollment.starts_at, activeEnrollment.ends_at)
      : null;

  const statsSegments: string[] = [];
  if (advisor.average_rating !== null && advisor.reviews_count > 0) {
    statsSegments.push(
      `${advisor.average_rating.toFixed(1)} (${advisor.reviews_count} ${
        advisor.reviews_count === 1 ? "review" : "reviews"
      })`,
    );
  } else {
    statsSegments.push("New Verified Advisor");
  }
  statsSegments.push(`${advisor.completion_rate}% Completion Rate`);
  if (advisor.experience_years !== null && advisor.experience_years > 0) {
    statsSegments.push(
      `${advisor.experience_years} ${
        advisor.experience_years === 1 ? "Year" : "Years"
      } Mentoring Students`,
    );
  }

  const handleConfirmPurchase = async () => {
    setBuyError(null);
    setBuyNotice(null);
    setIsBuying(true);
    try {
      const trimmedNote = enrollmentNote.trim();
      await onBuyPlan(advisor.user_id, trimmedNote || undefined);
      setCheckoutStep("details");
      setEnrollmentNote("");
      setBuyNotice(
        "Plan activated! Your enrollment period has started and advisor contact details are unlocked.",
      );
    } catch (err) {
      setBuyError(err instanceof Error ? err.message : "Could not complete mocked checkout.");
    } finally {
      setIsBuying(false);
    }
  };

  const handleReviewSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = comment.trim();
    if (trimmed.length < 5) {
      setReviewError("Please write at least 5 characters for your review.");
      return;
    }
    setReviewError(null);
    setIsSubmittingReview(true);
    try {
      await onSubmitReview(advisor.user_id, rating, trimmed);
      setComment("");
      setIsReviewOpen(false);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Failed to submit review.");
    } finally {
      setIsSubmittingReview(false);
    }
  };

  return (
    <div
      className="advisors-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isBuying && !isSubmittingReview) {
          onClose();
        }
      }}
    >
      <div
        className="advisors-modal advisors-modal--profile"
        role="dialog"
        aria-modal="true"
        aria-labelledby="advisor-profile-modal-title"
      >
        <div className="advisors-modal__header advisors-modal__header--profile">
          <div className="advisor-profile-hero">
            <span className="advisor-avatar advisor-avatar--lg" aria-hidden="true">
              {getInitials(advisor.display_name)}
            </span>
            <div className="advisor-profile-hero__info">
              <div className="advisor-name-row">
                <h3 id="advisor-profile-modal-title" className="advisor-profile-hero__name">
                  {advisor.display_name}
                </h3>
                {advisor.is_verified && (
                  <span className="advisor-verified-icon" title="Verified financial advisor">
                    <VerifiedSealIcon />
                  </span>
                )}
              </div>
              <p className="advisor-profile-hero__subtitle">
                {advisor.headline || advisor.specialization || "Certified Financial Advisor"}
              </p>
              <div className="advisor-stats-pill">
                <StarOutlineIcon />
                <span>{statsSegments.join(" • ")}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="advisors-modal__close"
            onClick={onClose}
            aria-label="Close modal"
            disabled={isBuying || isSubmittingReview}
          >
            &times;
          </button>
        </div>

        <div className="advisors-modal__body">
          {advisor.bio && <p className="advisor-profile-bio">{advisor.bio}</p>}

          <div className="advisor-profile-divider" />

          <section className="advisor-detail-card" aria-label="Background and education">
            <h4 className="advisor-detail-card__title">Background &amp; Education</h4>
            <div className="advisor-detail-card__lines">
              {advisor.education && (
                <p>
                  <strong>Education:</strong> {advisor.education}
                </p>
              )}
              {advisor.accreditation_details && (
                <p>
                  <strong>Accreditations:</strong> {advisor.accreditation_details}
                </p>
              )}
              {advisor.methodology && (
                <p>
                  <strong>Tools &amp; Methodology:</strong> {advisor.methodology}
                </p>
              )}
            </div>
          </section>

          <section
            className="advisor-detail-card advisor-detail-card--plan"
            aria-label="Saving plan"
          >
            <div className="advisor-plan-detail__head">
              <div>
                <h4 className="advisor-plan-detail__title">{advisor.plan_title}</h4>
                <p className="advisor-plan-detail__price-row">
                  <span className="advisor-plan-detail__price">{priceLabel}</span>{" "}
                  <span className="advisor-plan-detail__billing">
                    &bull; {durationLabel} program
                  </span>
                </p>
              </div>
              <span className="advisor-duration-chip">{durationLabel}</span>
            </div>

            {advisor.plan_highlights.length > 0 && (
              <div className="advisor-plan-detail__included">
                <p className="advisor-plan-detail__included-label">What&apos;s included</p>
                <ul className="advisor-plan-detail__list">
                  {advisor.plan_highlights.map((item, idx) => (
                    <li key={`${advisor.user_id}-hl-${idx}`}>
                      <span className="advisor-check-icon">
                        <CheckIcon />
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {buyNotice && (
              <div className="advisors-banner advisors-banner--success" role="status">
                {buyNotice}
              </div>
            )}
            {buyError && (
              <div className="advisors-banner advisors-banner--error" role="alert">
                {buyError}
              </div>
            )}

            {isEnrolledHere ? (
              <div className="advisor-client-unlocked" role="status">
                <div className="advisor-client-unlocked__top">
                  <span className="advisor-client-unlocked__badge">Active Plan Enrolled</span>
                  {activeTiming && (
                    <span className="advisor-client-unlocked__remaining">
                      {activeTiming.remainingLabel}
                    </span>
                  )}
                </div>
                {activeEnrollment && (
                  <p className="advisor-client-unlocked__period">
                    Period: <strong>{formatDateShort(activeEnrollment.starts_at)}</strong> &ndash;{" "}
                    <strong>{formatDateShort(activeEnrollment.ends_at)}</strong>
                  </p>
                )}
                {advisor.advisor_contact && (
                  <p className="advisor-client-unlocked__contact">
                    Direct advisor contact: <strong>{advisor.advisor_contact}</strong>
                  </p>
                )}
                <div className="advisor-client-unlocked__actions">
                  <button
                    type="button"
                    className="advisors-btn advisors-btn--outline advisors-btn--sm"
                    onClick={() => {
                      onClose();
                      onGoToMyPlan();
                    }}
                  >
                    Open in My Plan &amp; History
                  </button>
                </div>
              </div>
            ) : hasOtherActivePlan && activeEnrollment ? (
              <div className="advisor-plan-locked-notice" role="status">
                <p>
                  You already have an active plan (<strong>{activeEnrollment.plan_title}</strong>{" "}
                  with <strong>{activeEnrollment.advisor_name}</strong>) running until{" "}
                  <strong>{formatDateShort(activeEnrollment.ends_at)}</strong>.
                </p>
                <button
                  type="button"
                  className="advisors-btn advisors-btn--outline advisors-btn--sm"
                  onClick={() => {
                    onClose();
                    onGoToMyPlan();
                  }}
                >
                  View Current Active Plan
                </button>
              </div>
            ) : checkoutStep === "summary" ? (
              <div className="advisor-checkout-box" aria-label="Enrollment checkout summary">
                <div className="advisor-checkout-box__summary">
                  <div className="advisor-checkout-box__row">
                    <span>Selected Plan</span>
                    <strong>{advisor.plan_title}</strong>
                  </div>
                  <div className="advisor-checkout-box__row">
                    <span>Active Period</span>
                    <strong>
                      {formatDateShort(estimatedStart)} &ndash; {formatDateShort(estimatedEnd)} (
                      {durationLabel})
                    </strong>
                  </div>
                  <div className="advisor-checkout-box__row advisor-checkout-box__row--total">
                    <span>Total Due</span>
                    <strong>{priceLabel}</strong>
                  </div>
                </div>

                <div className="advisors-form-field">
                  <label htmlFor="enrollment-note-input">
                    Your financial goal or note for {advisor.display_name} (optional)
                  </label>
                  <textarea
                    id="enrollment-note-input"
                    rows={2}
                    value={enrollmentNote}
                    onChange={(event) => setEnrollmentNote(event.target.value)}
                    placeholder="E.g., Organize rent and reduce food delivery spending over this period..."
                  />
                </div>

                {/* Placeholder container prepared for future Stripe Embedded Payment Element */}
                <div className="advisor-payment-placeholder">
                  <strong>Mock Checkout Active</strong>
                  <span>
                    Stripe Embedded Payment Element will mount here when online billing is enabled.
                  </span>
                </div>

                <div className="advisor-checkout-box__actions">
                  <button
                    type="button"
                    className="advisors-btn advisors-btn--outline"
                    onClick={() => setCheckoutStep("details")}
                    disabled={isBuying}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="advisors-btn advisors-btn--primary"
                    onClick={() => void handleConfirmPurchase()}
                    disabled={isBuying}
                  >
                    {isBuying ? "Activating plan..." : `Confirm & Activate Plan (${priceLabel})`}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="advisors-btn advisors-btn--primary advisors-btn--full"
                onClick={() => {
                  setBuyError(null);
                  setBuyNotice(null);
                  setCheckoutStep("summary");
                }}
              >
                {advisor.is_client
                  ? `Re-enroll in Plan (${priceLabel} • ${durationLabel})`
                  : `Select Saving Plan (${priceLabel} • ${durationLabel})`}
              </button>
            )}
          </section>

          <section className="advisor-modal-articles" aria-label="Published articles">
            <div className="advisor-modal-articles__header">
              <h4>Published Articles</h4>
              {!isLoadingArticles && !articlesError && (
                <span className="advisor-modal-articles__count">
                  {articles.length} {articles.length === 1 ? "article" : "articles"}
                </span>
              )}
            </div>

            {isLoadingArticles ? (
              <p className="advisor-empty-reviews" role="status">
                Loading published articles...
              </p>
            ) : articlesError ? (
              <div className="advisors-banner advisors-banner--error" role="alert">
                {articlesError}
              </div>
            ) : articles.length === 0 ? (
              <p className="advisor-empty-reviews">No published articles yet from this advisor.</p>
            ) : (
              <div className="advisor-modal-articles__grid">
                {articles.map((article) => (
                  <button
                    key={article.id}
                    type="button"
                    className="advisor-article-card"
                    onClick={() => setSelectedArticle(article)}
                  >
                    <div className="advisor-article-card__meta">
                      <span className="advisor-article-card__topic">{article.topic}</span>
                      <span className="advisor-article-card__info">
                        {article.reading_time_minutes} min read &bull;{" "}
                        {formatDateShort(article.published_at ?? article.updated_at)}
                      </span>
                    </div>
                    <h5 className="advisor-article-card__title">{article.title}</h5>
                    <p className="advisor-article-card__excerpt">{article.excerpt}</p>
                    <span className="advisor-article-card__cta">Read article &rarr;</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="advisor-modal-reviews" aria-label="Student reviews">
            <div className="advisor-modal-reviews__header">
              <h4>Student Reviews ({advisor.reviews_count})</h4>
              {advisor.is_client ? (
                <button
                  type="button"
                  className="advisor-write-review-btn advisor-write-review-btn--enabled"
                  onClick={() => setIsReviewOpen((prev) => !prev)}
                >
                  {advisor.has_reviewed ? "Update Your Review" : "Write a Review"}
                </button>
              ) : (
                <button
                  type="button"
                  className="advisor-write-review-btn"
                  disabled
                  title="Purchase this saving plan to unlock student reviews"
                >
                  Write a Review <span>(Clients only)</span>
                </button>
              )}
            </div>

            {isReviewOpen && advisor.is_client && (
              <form className="advisor-review-form" onSubmit={(e) => void handleReviewSubmit(e)}>
                <div className="advisor-review-form__row">
                  <label htmlFor="advisor-review-rating">Rating</label>
                  <select
                    id="advisor-review-rating"
                    value={rating}
                    onChange={(event) => setRating(Number(event.target.value))}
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

                <label htmlFor="advisor-review-comment" className="advisor-review-form__label">
                  Your feedback
                </label>
                <textarea
                  id="advisor-review-comment"
                  rows={3}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Share how this saving plan helped you manage your monthly budget..."
                />

                {reviewError && (
                  <p className="advisors-field-error" role="alert">
                    {reviewError}
                  </p>
                )}

                <div className="advisor-review-form__actions">
                  <button
                    type="button"
                    className="advisors-btn advisors-btn--outline"
                    onClick={() => setIsReviewOpen(false)}
                    disabled={isSubmittingReview}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="advisors-btn advisors-btn--primary"
                    disabled={isSubmittingReview}
                  >
                    {isSubmittingReview ? "Submitting..." : "Publish Review"}
                  </button>
                </div>
              </form>
            )}

            {advisor.reviews.length === 0 ? (
              <p className="advisor-empty-reviews">
                No student reviews yet. Be the first client to share your experience.
              </p>
            ) : (
              <div className="advisor-modal-reviews__grid">
                {advisor.reviews.map((review) => (
                  <article key={review.id} className="advisor-review-card">
                    <div className="advisor-review-card__top">
                      <strong>{review.student_name}</strong>
                      <span className="advisor-review-card__rating">
                        <StarOutlineIcon />
                        <span>{review.rating.toFixed(1)}</span>
                      </span>
                    </div>
                    <p className="advisor-review-card__comment">{review.comment}</p>
                    {review.advisor_reply && (
                      <div className="advisor-review-card__reply">
                        <strong>Advisor reply:</strong> {review.advisor_reply}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <ArticleReaderModal
        article={selectedArticle}
        canManage={false}
        onClose={() => setSelectedArticle(null)}
      />
    </div>
  );
}
