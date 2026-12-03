import { type FormEvent, useEffect, useRef, useState } from "react";

import type {
  CreateSavingsGoalPayload,
  SavingsGoalItem,
  UpdateSavingsGoalPayload,
} from "../../types/dashboard";
import "./SavingsGoalsCard.css";

export interface SavingsGoalModalProps {
  isOpen: boolean;
  editingGoal: SavingsGoalItem | null;
  onClose: () => void;
  onCreate: (payload: CreateSavingsGoalPayload) => Promise<void>;
  onUpdate: (goalId: number, payload: UpdateSavingsGoalPayload) => Promise<void>;
  onDelete?: (goalId: number) => Promise<void>;
}

interface GoalFormErrors {
  name?: string;
  targetAmount?: string;
  savedAmount?: string;
}

function validateGoalForm(name: string, targetAmount: string, savedAmount: string): GoalFormErrors {
  const errors: GoalFormErrors = {};

  const trimmedName = name.trim();
  if (!trimmedName) {
    errors.name = "Goal name is required.";
  } else if (trimmedName.length > 120) {
    errors.name = "Goal name cannot exceed 120 characters.";
  }

  const trimmedTarget = targetAmount.trim();
  const parsedTarget = Number(trimmedTarget);
  if (!trimmedTarget) {
    errors.targetAmount = "Target amount is required.";
  } else if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
    errors.targetAmount = "Target amount must be greater than 0.";
  } else if (!/^\d{1,10}(\.\d{1,2})?$/.test(trimmedTarget)) {
    errors.targetAmount = "Use up to 2 decimal places.";
  }

  const trimmedSaved = savedAmount.trim();
  if (trimmedSaved) {
    const parsedSaved = Number(trimmedSaved);
    if (!Number.isFinite(parsedSaved) || parsedSaved < 0) {
      errors.savedAmount = "Saved amount cannot be negative.";
    } else if (!/^\d{1,10}(\.\d{1,2})?$/.test(trimmedSaved)) {
      errors.savedAmount = "Use up to 2 decimal places.";
    }
  }

  return errors;
}

export function SavingsGoalModal({
  isOpen,
  editingGoal,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: SavingsGoalModalProps) {
  const [name, setName] = useState<string>(editingGoal?.name ?? "");
  const [targetAmount, setTargetAmount] = useState<string>(
    editingGoal ? String(Number(editingGoal.target_amount)) : "",
  );
  const [savedAmount, setSavedAmount] = useState<string>(
    editingGoal ? String(Number(editingGoal.saved_amount)) : "0",
  );
  const [deadline, setDeadline] = useState<string>(editingGoal?.deadline ?? "");
  const [errors, setErrors] = useState<GoalFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      nameInputRef.current?.focus();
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const validationErrors = validateGoalForm(name, targetAmount, savedAmount);
    setErrors(validationErrors);
    setServerError(null);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const normalizedTarget = Number(targetAmount.trim()).toFixed(2);
      const normalizedSaved = savedAmount.trim() ? Number(savedAmount.trim()).toFixed(2) : "0.00";
      const normalizedDeadline = deadline.trim() ? deadline.trim() : null;

      if (editingGoal) {
        await onUpdate(editingGoal.id, {
          name: name.trim(),
          target_amount: normalizedTarget,
          saved_amount: normalizedSaved,
          deadline: normalizedDeadline,
        });
      } else {
        await onCreate({
          name: name.trim(),
          target_amount: normalizedTarget,
          saved_amount: normalizedSaved,
          deadline: normalizedDeadline,
        });
      }
    } catch (error: unknown) {
      setServerError(
        error instanceof Error ? error.message : "Failed to save goal. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!editingGoal || !onDelete || isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    setServerError(null);
    try {
      await onDelete(editingGoal.id);
    } catch (error: unknown) {
      setServerError(
        error instanceof Error ? error.message : "Failed to delete goal. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="goal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="goal-modal">
        <header className="goal-modal__header">
          <div>
            <h3 id="goal-modal-title" className="goal-modal__title">
              {editingGoal ? "Edit Savings Goal" : "New Savings Goal"}
            </h3>
            <p className="goal-modal__subtitle">
              {editingGoal
                ? "Adjust your target, saved progress, or deadline."
                : "Set a clear target and track your savings step by step."}
            </p>
          </div>
          <button
            type="button"
            className="goal-modal__close"
            aria-label="Close modal"
            disabled={isSubmitting}
            onClick={onClose}
          >
            &times;
          </button>
        </header>

        <form
          className="goal-modal__form"
          onSubmit={(event) => void handleSubmit(event)}
          noValidate
        >
          {serverError && (
            <div className="goal-modal__alert" role="alert">
              {serverError}
            </div>
          )}

          <div className="goal-modal__field">
            <label htmlFor="goal-name">Goal Name</label>
            <input
              ref={nameInputRef}
              id="goal-name"
              name="name"
              type="text"
              maxLength={120}
              placeholder="e.g., Emergency Fund"
              value={name}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.name)}
              onChange={(event) => {
                setName(event.target.value);
                if (errors.name) {
                  setErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
            />
            {errors.name && <p className="goal-modal__error">{errors.name}</p>}
          </div>

          <div className="goal-modal__row">
            <div className="goal-modal__field">
              <label htmlFor="goal-target">Target Amount (RON)</label>
              <input
                id="goal-target"
                name="targetAmount"
                type="number"
                min="0.01"
                step="0.01"
                placeholder="1000.00"
                value={targetAmount}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.targetAmount)}
                onChange={(event) => {
                  setTargetAmount(event.target.value);
                  if (errors.targetAmount) {
                    setErrors((prev) => ({ ...prev, targetAmount: undefined }));
                  }
                }}
              />
              {errors.targetAmount && <p className="goal-modal__error">{errors.targetAmount}</p>}
            </div>

            <div className="goal-modal__field">
              <label htmlFor="goal-saved">Saved So Far (RON)</label>
              <input
                id="goal-saved"
                name="savedAmount"
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={savedAmount}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.savedAmount)}
                onChange={(event) => {
                  setSavedAmount(event.target.value);
                  if (errors.savedAmount) {
                    setErrors((prev) => ({ ...prev, savedAmount: undefined }));
                  }
                }}
              />
              {errors.savedAmount && <p className="goal-modal__error">{errors.savedAmount}</p>}
            </div>
          </div>

          <div className="goal-modal__field">
            <label htmlFor="goal-deadline">
              Target Date <span className="goal-modal__optional">(optional)</span>
            </label>
            <input
              id="goal-deadline"
              name="deadline"
              type="date"
              value={deadline}
              disabled={isSubmitting}
              onChange={(event) => setDeadline(event.target.value)}
            />
          </div>

          <footer className="goal-modal__footer">
            {editingGoal && onDelete ? (
              <button
                type="button"
                className="goal-modal__btn goal-modal__btn--danger"
                disabled={isSubmitting}
                onClick={() => void handleDeleteClick()}
              >
                Delete Goal
              </button>
            ) : (
              <span />
            )}

            <div className="goal-modal__footer-right">
              <button
                type="button"
                className="goal-modal__btn goal-modal__btn--secondary"
                disabled={isSubmitting}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="goal-modal__btn goal-modal__btn--primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Saving..." : editingGoal ? "Save Changes" : "Create Goal"}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
