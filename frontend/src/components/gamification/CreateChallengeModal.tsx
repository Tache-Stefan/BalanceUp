import { type FormEvent, useEffect, useRef, useState } from "react";

import type { CategoryItem } from "../../types/budget";
import type {
  ChallengeCreatePayload,
  ChallengeUpdatePayload,
  ManagedChallengeItem,
} from "../../types/gamification";

export interface CreateChallengeModalProps {
  isOpen: boolean;
  categories: CategoryItem[];
  editingChallenge?: ManagedChallengeItem | null;
  onClose: () => void;
  onCreate: (payload: ChallengeCreatePayload) => Promise<void>;
  onUpdate?: (challengeId: number, payload: ChallengeUpdatePayload) => Promise<void>;
}

interface FormErrors {
  title?: string;
  maxAmount?: string;
  durationDays?: string;
  availableFrom?: string;
  availableUntil?: string;
  pointsReward?: string;
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseIsoDate(isoDate: string): Date | null {
  const parts = isoDate.split("-");
  if (parts.length !== 3) {
    return null;
  }
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function addDaysIso(isoDate: string, days: number): string {
  const base = parseIsoDate(isoDate) ?? new Date();
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return toIsoDate(next);
}

function getInclusiveDaySpan(fromIso: string, untilIso: string): number | null {
  const start = parseIsoDate(fromIso);
  const end = parseIsoDate(untilIso);
  if (!start || !end) {
    return null;
  }
  const diffMs = end.getTime() - start.getTime();
  return Math.round(diffMs / 86400000) + 1;
}

function formatReadableDate(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) {
    return "Select date";
  }
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getDateHelperText(fromIso: string, untilIso: string): string {
  const span = getInclusiveDaySpan(fromIso, untilIso);
  const start = parseIsoDate(fromIso);
  if (span === null || span < 1 || !start) {
    return "Select start and end dates for this challenge.";
  }

  const todayIso = toIsoDate(new Date());
  const dayWord = span === 1 ? "day" : "days";
  if (fromIso === todayIso) {
    return `Starts today · ${span} ${dayWord}, including start and end dates`;
  }
  const weekday = start.toLocaleDateString("en-US", { weekday: "long" });
  return `Starts ${weekday} · ${span} ${dayWord}, including start and end dates`;
}

function CartIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
      <path d="M2 3h3l2.4 12.2a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 2-1.6L22 7H6" />
    </svg>
  );
}

function CalendarPlusIcon() {
  return (
    <svg
      width="17"
      height="17"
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
      <line x1="12" y1="18" x2="12" y2="12" />
      <line x1="9" y1="15" x2="15" y2="15" />
    </svg>
  );
}

function StarOutlineIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function WalletLimitIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

function formatCategoryOptionLabel(name: string): string {
  if (name === "Food Delivery & Dining") {
    return "Food & Dining";
  }
  return name;
}

function validateChallengeForm(values: {
  title: string;
  maxAmount: string;
  durationDays: number;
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

  if (
    !Number.isInteger(values.durationDays) ||
    values.durationDays < 1 ||
    values.durationDays > 365
  ) {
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

export function CreateChallengeModal(props: CreateChallengeModalProps) {
  if (!props.isOpen) {
    return null;
  }

  return (
    <CreateChallengeModalContent
      key={props.editingChallenge ? `edit-${props.editingChallenge.id}` : "create-new"}
      {...props}
    />
  );
}

function CreateChallengeModalContent({
  categories,
  editingChallenge = null,
  onClose,
  onCreate,
  onUpdate,
}: CreateChallengeModalProps) {
  const isEditing = Boolean(editingChallenge);
  const globalExpenseCategories = categories.filter(
    (cat) => cat.user_id === null && cat.type === "expense" && cat.is_active,
  );

  const defaultCategoryId = (() => {
    const foodCat = globalExpenseCategories.find((cat) => cat.name.toLowerCase().includes("food"));
    return foodCat ? String(foodCat.id) : "";
  })();

  const [title, setTitle] = useState(() => editingChallenge?.title ?? "");
  const [description, setDescription] = useState(() => editingChallenge?.description ?? "");
  const [categoryId, setCategoryId] = useState<string>(() =>
    editingChallenge
      ? editingChallenge.category_id
        ? String(editingChallenge.category_id)
        : ""
      : defaultCategoryId,
  );
  const [durationDays, setDurationDays] = useState<number>(
    () => editingChallenge?.duration_days ?? 7,
  );
  const [availableFrom, setAvailableFrom] = useState<string>(
    () => editingChallenge?.available_from ?? toIsoDate(new Date()),
  );
  const [availableUntil, setAvailableUntil] = useState<string>(
    () => editingChallenge?.available_until ?? addDaysIso(toIsoDate(new Date()), 6),
  );
  const [pointsReward, setPointsReward] = useState(() =>
    editingChallenge ? String(editingChallenge.points_reward) : "20",
  );
  const [maxAmount, setMaxAmount] = useState(() =>
    editingChallenge ? String(Number(editingChallenge.max_amount)) : "0",
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      titleInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSubmitting, onClose]);

  const updateDuration = (nextDays: number) => {
    const clamped = Math.min(365, Math.max(1, nextDays));
    setDurationDays(clamped);
    if (availableFrom) {
      setAvailableUntil(addDaysIso(availableFrom, clamped - 1));
    }
    if (errors.durationDays) {
      setErrors((prev) => ({ ...prev, durationDays: undefined }));
    }
  };

  const handleStartDateChange = (nextFrom: string) => {
    setAvailableFrom(nextFrom);
    if (nextFrom) {
      setAvailableUntil(addDaysIso(nextFrom, durationDays - 1));
    }
    if (errors.availableFrom || errors.availableUntil) {
      setErrors((prev) => ({ ...prev, availableFrom: undefined, availableUntil: undefined }));
    }
  };

  const handleEndDateChange = (nextUntil: string) => {
    setAvailableUntil(nextUntil);
    const span = getInclusiveDaySpan(availableFrom, nextUntil);
    if (span !== null && span >= 1 && span <= 365) {
      setDurationDays(span);
    }
    if (errors.availableUntil) {
      setErrors((prev) => ({ ...prev, availableUntil: undefined }));
    }
  };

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
      const cleanedDescription = description.trim() ? description.trim() : null;
      const parsedCategoryId = categoryId ? Number(categoryId) : null;
      const parsedPoints = Number(pointsReward.trim());
      const formattedMaxAmount = Number(maxAmount.trim()).toFixed(2);

      if (editingChallenge && onUpdate) {
        await onUpdate(editingChallenge.id, {
          title: title.trim(),
          description: cleanedDescription,
          category_id: parsedCategoryId,
          max_amount: formattedMaxAmount,
          duration_days: durationDays,
          available_from: availableFrom,
          available_until: availableUntil,
          points_reward: parsedPoints,
        });
      } else {
        await onCreate({
          title: title.trim(),
          description: cleanedDescription,
          category_id: parsedCategoryId,
          max_amount: formattedMaxAmount,
          duration_days: durationDays,
          available_from: availableFrom,
          available_until: availableUntil,
          points_reward: parsedPoints,
          is_active: true,
        });
      }
    } catch (error: unknown) {
      setServerError(
        error instanceof Error
          ? error.message
          : isEditing
            ? "Failed to update challenge. Please try again."
            : "Failed to create challenge. Please try again.",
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
      <div className="gamif-modal gamif-modal--periodic">
        <header className="periodic-modal__header">
          <div>
            <h3 id="create-challenge-title" className="periodic-modal__title">
              {isEditing ? "Edit Periodic Challenge" : "Create Periodic Challenge"}
            </h3>
            <p className="periodic-modal__subtitle">
              Set up a short-term habit challenge and reward points for students.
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

        <form className="periodic-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
          <div className="periodic-form__body">
            {serverError && (
              <div className="gamif-form__alert" role="alert">
                {serverError}
              </div>
            )}

            <div className="periodic-field">
              <label htmlFor="challenge-title">Challenge Title</label>
              <input
                ref={titleInputRef}
                id="challenge-title"
                name="title"
                type="text"
                className="periodic-input"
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

            <div className="periodic-row">
              <div className="periodic-field">
                <label htmlFor="challenge-category">Targeted / Restricted Category</label>
                <div className="periodic-select-wrap">
                  <span className="periodic-input-icon">
                    <CartIcon />
                  </span>
                  <select
                    id="challenge-category"
                    name="categoryId"
                    className="periodic-select"
                    value={categoryId}
                    disabled={isSubmitting}
                    onChange={(event) => setCategoryId(event.target.value)}
                  >
                    <option value="">All Categories</option>
                    {globalExpenseCategories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {formatCategoryOptionLabel(category.name)}
                      </option>
                    ))}
                  </select>
                  <span className="periodic-chevron">
                    <ChevronDownIcon />
                  </span>
                </div>
              </div>

              <div className="periodic-field">
                <label htmlFor="challenge-duration">Duration (Days)</label>
                <div className="periodic-stepper">
                  <span className="periodic-stepper__display" aria-live="polite">
                    {durationDays} {durationDays === 1 ? "day" : "days"}
                  </span>
                  <input
                    id="challenge-duration"
                    name="durationDays"
                    type="number"
                    className="periodic-stepper__sr-input"
                    min={1}
                    max={365}
                    value={durationDays}
                    disabled={isSubmitting}
                    aria-label="Duration (Days)"
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      if (Number.isFinite(next) && next >= 1) {
                        updateDuration(Math.floor(next));
                      }
                    }}
                  />
                  <div className="periodic-stepper__controls">
                    <button
                      type="button"
                      className="periodic-stepper__btn"
                      aria-label="Decrease duration"
                      disabled={isSubmitting || durationDays <= 1}
                      onClick={() => updateDuration(durationDays - 1)}
                    >
                      &minus;
                    </button>
                    <button
                      type="button"
                      className="periodic-stepper__btn periodic-stepper__btn--plus"
                      aria-label="Increase duration"
                      disabled={isSubmitting || durationDays >= 365}
                      onClick={() => updateDuration(durationDays + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
                {errors.durationDays && <p className="gamif-form__error">{errors.durationDays}</p>}
              </div>
            </div>

            <div className="periodic-field">
              <span className="periodic-field__group-label">Start &amp; End Date</span>
              <div className="periodic-row">
                <div className="periodic-date-wrap">
                  <span className="periodic-input-icon periodic-input-icon--green">
                    <CalendarPlusIcon />
                  </span>
                  <span className="periodic-date-text">{formatReadableDate(availableFrom)}</span>
                  <span className="periodic-chevron">
                    <ChevronDownIcon />
                  </span>
                  <input
                    id="challenge-available-from"
                    name="availableFrom"
                    type="date"
                    aria-label="Start Date"
                    className="periodic-date-native"
                    value={availableFrom}
                    disabled={isSubmitting}
                    aria-invalid={Boolean(errors.availableFrom)}
                    onChange={(event) => handleStartDateChange(event.target.value)}
                  />
                </div>

                <div className="periodic-date-wrap">
                  <span className="periodic-input-icon periodic-input-icon--green">
                    <CalendarPlusIcon />
                  </span>
                  <span className="periodic-date-text">{formatReadableDate(availableUntil)}</span>
                  <span className="periodic-chevron">
                    <ChevronDownIcon />
                  </span>
                  <input
                    id="challenge-available-until"
                    name="availableUntil"
                    type="date"
                    aria-label="End Date"
                    className="periodic-date-native"
                    value={availableUntil}
                    disabled={isSubmitting}
                    aria-invalid={Boolean(errors.availableUntil)}
                    onChange={(event) => handleEndDateChange(event.target.value)}
                  />
                </div>
              </div>
              <p className="periodic-helper">{getDateHelperText(availableFrom, availableUntil)}</p>
              {errors.availableFrom && <p className="gamif-form__error">{errors.availableFrom}</p>}
              {errors.availableUntil && (
                <p className="gamif-form__error">{errors.availableUntil}</p>
              )}
            </div>

            <div className="periodic-row">
              <div className="periodic-field">
                <label htmlFor="challenge-points">Point Reward</label>
                <div className="periodic-reward-wrap">
                  <span className="periodic-input-icon periodic-input-icon--green">
                    <StarOutlineIcon />
                  </span>
                  <input
                    id="challenge-points"
                    name="pointsReward"
                    type="number"
                    className="periodic-reward-input"
                    min={1}
                    max={10000}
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
                  <span className="periodic-reward-suffix">Points</span>
                </div>
                {errors.pointsReward && <p className="gamif-form__error">{errors.pointsReward}</p>}
              </div>

              <div className="periodic-field">
                <label htmlFor="challenge-max-amount">Max Spending Limit</label>
                <div className="periodic-reward-wrap">
                  <span className="periodic-input-icon periodic-input-icon--green">
                    <WalletLimitIcon />
                  </span>
                  <input
                    id="challenge-max-amount"
                    name="maxAmount"
                    type="number"
                    className="periodic-reward-input"
                    min={0}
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
                  <span className="periodic-reward-suffix">RON</span>
                </div>
                <p className="periodic-helper">
                  {Number(maxAmount) === 0
                    ? "0 RON = no expenses allowed"
                    : "Fails if category spend exceeds limit"}
                </p>
                {errors.maxAmount && <p className="gamif-form__error">{errors.maxAmount}</p>}
              </div>
            </div>

            <div className="periodic-field">
              <label htmlFor="challenge-description">Short Description / Rule</label>
              <textarea
                id="challenge-description"
                name="description"
                className="periodic-textarea"
                rows={3}
                maxLength={2000}
                placeholder="No expenses allowed in the selected category during this period."
                value={description}
                disabled={isSubmitting}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
          </div>

          <footer className="periodic-modal__footer">
            <span className="periodic-modal__footer-note">
              Automatically monitored via transaction logs
            </span>
            <div className="gamif-modal__footer-actions">
              <button
                type="button"
                className="periodic-btn periodic-btn--cancel"
                disabled={isSubmitting}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="periodic-btn periodic-btn--launch"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? isEditing
                    ? "Saving..."
                    : "Launching..."
                  : isEditing
                    ? "Save Changes"
                    : "Launch Challenge"}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
