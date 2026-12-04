import { type FormEvent, useEffect, useRef, useState } from "react";

import type { CategoryItem } from "../../types/budget";
import type { ChallengeCreatePayload } from "../../types/gamification";

export interface CreateChallengeModalProps {
  isOpen: boolean;
  categories: CategoryItem[];
  onClose: () => void;
  onCreate: (payload: ChallengeCreatePayload) => Promise<void>;
}

interface FormErrors {
  title?: string;
  maxAmount?: string;
  durationDays?: string;
  availableFrom?: string;
  availableUntil?: string;
  pointsReward?: string;
}

function getTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getFutureIso(daysAhead: number): string {
  const target = new Date();
  target.setDate(target.getDate() + daysAhead);
  const year = target.getFullYear();
  const month = String(target.getMonth() + 1).padStart(2, "0");
  const day = String(target.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function validateChallengeForm(values: {
  title: string;
  maxAmount: string;
  durationDays: string;
  availableFrom: string;
  availableUntil: string;
  pointsReward: string;
}): FormErrors {
  const errors: FormErrors = {};

  const trimmedTitle = values.title.trim();
  if (trimmedTitle.length < 3) {
    errors.title = "Title must be at least 3 characters.";
  } else if (trimmedTitle.length > 150) {
    errors.title = "Title cannot exceed 150 characters.";
  }

  const parsedMax = Number(values.maxAmount.trim());
  if (values.maxAmount.trim() === "" || !Number.isFinite(parsedMax) || parsedMax < 0) {
    errors.maxAmount = "Max spending limit must be 0 or greater.";
  }

  const parsedDuration = Number(values.durationDays.trim());
  if (!Number.isInteger(parsedDuration) || parsedDuration < 1 || parsedDuration > 365) {
    errors.durationDays = "Duration must be between 1 and 365 days.";
  }

  const parsedPoints = Number(values.pointsReward.trim());
  if (!Number.isInteger(parsedPoints) || parsedPoints < 1 || parsedPoints > 10000) {
    errors.pointsReward = "Points reward must be between 1 and 10,000.";
  }

  if (!values.availableFrom) {
    errors.availableFrom = "Start date is required.";
  }
  if (!values.availableUntil) {
    errors.availableUntil = "End date is required.";
  }
  if (
    values.availableFrom &&
    values.availableUntil &&
    values.availableUntil < values.availableFrom
  ) {
    errors.availableUntil = "End date must be on or after start date.";
  }

  return errors;
}

export function CreateChallengeModal({
  isOpen,
  categories,
  onClose,
  onCreate,
}: CreateChallengeModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [maxAmount, setMaxAmount] = useState("0");
  const [durationDays, setDurationDays] = useState("7");
  const [availableFrom, setAvailableFrom] = useState(getTodayIso);
  const [availableUntil, setAvailableUntil] = useState(() => getFutureIso(30));
  const [pointsReward, setPointsReward] = useState("20");
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      titleInputRef.current?.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const globalExpenseCategories = categories.filter(
    (cat) => cat.user_id === null && cat.type === "expense" && cat.is_active,
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const validationErrors = validateChallengeForm({
      title,
      maxAmount,
      durationDays,
      availableFrom,
      availableUntil,
      pointsReward,
    });
    setErrors(validationErrors);
    setServerError(null);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      await onCreate({
        title: title.trim(),
        description: description.trim() ? description.trim() : null,
        category_id: categoryId ? Number(categoryId) : null,
        max_amount: Number(maxAmount.trim()).toFixed(2),
        duration_days: Number(durationDays.trim()),
        available_from: availableFrom,
        available_until: availableUntil,
        points_reward: Number(pointsReward.trim()),
        is_active: true,
      });
    } catch (error: unknown) {
      setServerError(
        error instanceof Error ? error.message : "Failed to create challenge. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="gamif-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-challenge-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="gamif-modal gamif-modal--form">
        <header className="gamif-modal__header">
          <div>
            <h3 id="create-challenge-title" className="gamif-modal__title">
              Create Spending Challenge
            </h3>
            <p className="gamif-modal__subtitle">
              Publish a new timed quest for students to join and earn points.
            </p>
          </div>
          <button
            type="button"
            className="gamif-modal__close"
            aria-label="Close modal"
            disabled={isSubmitting}
            onClick={onClose}
          >
            &times;
          </button>
        </header>

        <form className="gamif-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
          {serverError && (
            <div className="gamif-form__alert" role="alert">
              {serverError}
            </div>
          )}

          <div className="gamif-form__field">
            <label htmlFor="challenge-title">Challenge Title</label>
            <input
              ref={titleInputRef}
              id="challenge-title"
              name="title"
              type="text"
              maxLength={150}
              placeholder="e.g., 7 Days Without Food Delivery"
              value={title}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.title)}
              onChange={(event) => {
                setTitle(event.target.value);
                if (errors.title) {
                  setErrors((prev) => ({ ...prev, title: undefined }));
                }
              }}
            />
            {errors.title && <p className="gamif-form__error">{errors.title}</p>}
          </div>

          <div className="gamif-form__field">
            <label htmlFor="challenge-description">
              Description <span className="gamif-form__optional">(optional)</span>
            </label>
            <textarea
              id="challenge-description"
              name="description"
              rows={2}
              maxLength={2000}
              placeholder="Explain the goal and how students stay on track."
              value={description}
              disabled={isSubmitting}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="gamif-form__row">
            <div className="gamif-form__field">
              <label htmlFor="challenge-category">Target Category</label>
              <select
                id="challenge-category"
                name="categoryId"
                value={categoryId}
                disabled={isSubmitting}
                onChange={(event) => setCategoryId(event.target.value)}
              >
                <option value="">All Expense Categories (Budgeting)</option>
                {globalExpenseCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="gamif-form__field">
              <label htmlFor="challenge-max-amount">Max Spending (RON)</label>
              <input
                id="challenge-max-amount"
                name="maxAmount"
                type="number"
                min="0"
                step="0.01"
                value={maxAmount}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.maxAmount)}
                onChange={(event) => {
                  setMaxAmount(event.target.value);
                  if (errors.maxAmount) {
                    setErrors((prev) => ({ ...prev, maxAmount: undefined }));
                  }
                }}
              />
              {errors.maxAmount && <p className="gamif-form__error">{errors.maxAmount}</p>}
            </div>
          </div>

          <div className="gamif-form__row">
            <div className="gamif-form__field">
              <label htmlFor="challenge-duration">Duration (Days)</label>
              <input
                id="challenge-duration"
                name="durationDays"
                type="number"
                min="1"
                max="365"
                value={durationDays}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.durationDays)}
                onChange={(event) => {
                  setDurationDays(event.target.value);
                  if (errors.durationDays) {
                    setErrors((prev) => ({ ...prev, durationDays: undefined }));
                  }
                }}
              />
              {errors.durationDays && <p className="gamif-form__error">{errors.durationDays}</p>}
            </div>

            <div className="gamif-form__field">
              <label htmlFor="challenge-points">Points Reward</label>
              <input
                id="challenge-points"
                name="pointsReward"
                type="number"
                min="1"
                max="10000"
                value={pointsReward}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.pointsReward)}
                onChange={(event) => {
                  setPointsReward(event.target.value);
                  if (errors.pointsReward) {
                    setErrors((prev) => ({ ...prev, pointsReward: undefined }));
                  }
                }}
              />
              {errors.pointsReward && <p className="gamif-form__error">{errors.pointsReward}</p>}
            </div>
          </div>

          <div className="gamif-form__row">
            <div className="gamif-form__field">
              <label htmlFor="challenge-available-from">Available From</label>
              <input
                id="challenge-available-from"
                name="availableFrom"
                type="date"
                value={availableFrom}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.availableFrom)}
                onChange={(event) => {
                  setAvailableFrom(event.target.value);
                  if (errors.availableFrom) {
                    setErrors((prev) => ({ ...prev, availableFrom: undefined }));
                  }
                }}
              />
              {errors.availableFrom && <p className="gamif-form__error">{errors.availableFrom}</p>}
            </div>

            <div className="gamif-form__field">
              <label htmlFor="challenge-available-until">Available Until</label>
              <input
                id="challenge-available-until"
                name="availableUntil"
                type="date"
                value={availableUntil}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.availableUntil)}
                onChange={(event) => {
                  setAvailableUntil(event.target.value);
                  if (errors.availableUntil) {
                    setErrors((prev) => ({ ...prev, availableUntil: undefined }));
                  }
                }}
              />
              {errors.availableUntil && (
                <p className="gamif-form__error">{errors.availableUntil}</p>
              )}
            </div>
          </div>

          <footer className="gamif-modal__footer">
            <span />
            <div className="gamif-modal__footer-actions">
              <button
                type="button"
                className="gamif-btn gamif-btn--secondary"
                disabled={isSubmitting}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="gamif-btn gamif-btn--primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Creating..." : "Create Challenge"}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
