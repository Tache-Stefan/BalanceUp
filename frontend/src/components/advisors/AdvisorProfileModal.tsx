import { useEffect, useState } from "react";

import type { AdvisorCatalogItem } from "../../types/advisor";

export interface AdvisorProfileModalProps {
  advisor: AdvisorCatalogItem | null;
  onClose: () => void;
  onBuyPlan: (advisorId: number) => Promise<void>;
  onSubmitReview: (advisorId: number, rating: number, comment: string) => Promise<void>;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatPrice(amount: number, currency: string): string {
  const formatted = Number.isInteger(amount) ? amount.toString() : amount.toFixed(2);
  return `${formatted} ${currency}`;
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
  onClose,
  onBuyPlan,
  onSubmitReview,
}: AdvisorProfileModalProps) {
  const [isBuying, setIsBuying] = useState(false);
  const [buyNotice, setBuyNotice] = useState<string | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);

  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [rating, setRating] = useState<number>(5.0);
  const [comment, setComment] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  useEffect(() => {
    if (!advisor) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBuying && !isSubmittingReview) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [advisor, isBuying, isSubmittingReview, onClose]);

  if (!advisor) {
    return null;
  }

  const priceLabel = formatPrice(advisor.consultation_price, advisor.currency);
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

  const handleBuyClick = async () => {
    setBuyError(null);
    setBuyNotice(null);
    setIsBuying(true);
    try {
      await onBuyPlan(advisor.user_id);
      setBuyNotice(
        "Mock payment completed! Your saving plan is now active and you can leave a review.",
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
            <h4 className="advisor-plan-detail__title">{advisor.plan_title}</h4>
            <p className="advisor-plan-detail__price-row">
              <span className="advisor-plan-detail__price">{priceLabel}</span>{" "}
              <span className="advisor-plan-detail__billing">(One-time payment)</span>
            </p>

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

            {advisor.is_client ? (
              <div className="advisor-client-unlocked" role="status">
                <span className="advisor-client-unlocked__badge">Plan Active (Mock Checkout)</span>
                {advisor.advisor_contact && (
                  <p className="advisor-client-unlocked__contact">
                    Direct advisor contact: <strong>{advisor.advisor_contact}</strong>
                  </p>
                )}
              </div>
            ) : (
              <button
                type="button"
                className="advisors-btn advisors-btn--primary advisors-btn--full"
                onClick={() => void handleBuyClick()}
                disabled={isBuying}
              >
                {isBuying ? "Processing mock payment..." : `Buy Saving Plan (${priceLabel})`}
              </button>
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
    </div>
  );
}
