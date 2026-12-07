import { type FormEvent, useState } from "react";

import type { BudgetItem, CategoryItem, UpsertBudgetPayload } from "../../types/budget";
import { formatMonthLabel } from "../../utils/budget";
import "./BudgetLimitModal.css";

export interface BudgetLimitModalProps {
  isOpen: boolean;
  month: string;
  categories: CategoryItem[];
  editingBudget: BudgetItem | null;
  onClose: () => void;
  onSave: (payload: UpsertBudgetPayload) => Promise<void>;
  onDelete?: (budgetId: number) => Promise<void>;
}

const ALERT_THRESHOLD_OPTIONS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

interface BudgetFormErrors {
  categoryId?: string;
  limitAmount?: string;
  alertThresholdPct?: string;
}

function validateBudgetForm(
  categoryId: string,
  limitAmount: string,
  alertThresholdPct: string,
): BudgetFormErrors {
  const errors: BudgetFormErrors = {};

  if (!categoryId) {
    errors.categoryId = "Please select an expense category.";
  }

  const trimmedAmount = limitAmount.trim();
  if (!trimmedAmount) {
    errors.limitAmount = "Monthly limit is required.";
  } else {
    const parsed = Number(trimmedAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      errors.limitAmount = "Monthly limit must be greater than 0.";
    } else if (!/^\d+(\.\d{1,2})?$/.test(trimmedAmount)) {
      errors.limitAmount = "Use up to 2 decimal places.";
    }
  }

  const trimmedThreshold = alertThresholdPct.trim();
  if (!trimmedThreshold) {
    errors.alertThresholdPct = "Alert threshold is required.";
  } else if (!/^\d+$/.test(trimmedThreshold)) {
    errors.alertThresholdPct = "Alert threshold must be a multiple of 10 between 10% and 100%.";
  } else {
    const parsedThreshold = Number(trimmedThreshold);
    if (parsedThreshold < 10 || parsedThreshold > 100 || parsedThreshold % 10 !== 0) {
      errors.alertThresholdPct = "Alert threshold must be a multiple of 10 between 10% and 100%.";
    }
  }

  return errors;
}

export function BudgetLimitModal({
  isOpen,
  month,
  categories,
  editingBudget,
  onClose,
  onSave,
  onDelete,
}: BudgetLimitModalProps) {
  const initialCategoryId = editingBudget
    ? String(editingBudget.category_id)
    : categories[0]
      ? String(categories[0].id)
      : "";
  const initialLimit = editingBudget ? String(Number(editingBudget.limit_amount)) : "";
  const rawThreshold = editingBudget?.alert_threshold_pct ?? 80;
  const initialThreshold = String(Math.min(100, Math.max(10, Math.round(rawThreshold / 10) * 10)));

  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [limitAmount, setLimitAmount] = useState(initialLimit);
  const [alertThresholdPct, setAlertThresholdPct] = useState(initialThreshold);
  const [errors, setErrors] = useState<BudgetFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const validationErrors = validateBudgetForm(categoryId, limitAmount, alertThresholdPct);
    setErrors(validationErrors);
    setServerError(null);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      await onSave({
        category_id: Number(categoryId),
        month,
        limit_amount: Number(limitAmount.trim()).toFixed(2),
        alert_threshold_pct: Number(alertThresholdPct.trim()),
      });
    } catch (error: unknown) {
      setServerError(
        error instanceof Error ? error.message : "Failed to save budget limit. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingBudget || !onDelete || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setServerError(null);
    try {
      await onDelete(editingBudget.id);
    } catch (error: unknown) {
      setServerError(
        error instanceof Error ? error.message : "Failed to delete budget limit. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="budget-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="budget-modal-title"
    >
      <div className="budget-modal">
        <header className="budget-modal__header">
          <div>
            <h3 id="budget-modal-title" className="budget-modal__title">
              Set/Edit Budget Limit
            </h3>
            <p className="budget-modal__subtitle">
              Make a little room for what matters this month.
            </p>
          </div>
          <button
            type="button"
            className="budget-modal__close"
            aria-label="Close modal"
            disabled={isSubmitting}
            onClick={onClose}
          >
            &times;
          </button>
        </header>

        <span className="budget-modal__pill">
          Monthly budget &middot; {formatMonthLabel(month)}
        </span>

        <form className="budget-modal__form" onSubmit={handleSubmit} noValidate>
          {serverError && (
            <div className="budget-modal__alert" role="alert">
              {serverError}
            </div>
          )}

          <div className="budget-modal__field">
            <label htmlFor="budget-category">Category</label>
            <select
              id="budget-category"
              name="categoryId"
              value={categoryId}
              disabled={isSubmitting || Boolean(editingBudget) || categories.length === 0}
              onChange={(event) => {
                setCategoryId(event.target.value);
                if (errors.categoryId) {
                  setErrors((prev) => ({ ...prev, categoryId: undefined }));
                }
              }}
            >
              {categories.length === 0 ? (
                <option value="">No expense categories available</option>
              ) : (
                categories.map((category) => (
                  <option key={category.id} value={String(category.id)}>
                    {category.name}
                  </option>
                ))
              )}
            </select>
            {errors.categoryId && <p className="budget-modal__error">{errors.categoryId}</p>}
          </div>

          <div className="budget-modal__field">
            <label htmlFor="budget-limit-amount">Monthly Limit (RON)</label>
            <div className="budget-modal__amount-wrap">
              <input
                id="budget-limit-amount"
                name="limitAmount"
                type="number"
                min="0.01"
                step="0.01"
                placeholder="800"
                value={limitAmount}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.limitAmount)}
                onChange={(event) => {
                  setLimitAmount(event.target.value);
                  if (errors.limitAmount) {
                    setErrors((prev) => ({ ...prev, limitAmount: undefined }));
                  }
                }}
              />
              <span className="budget-modal__currency">RON</span>
            </div>
            <p className="budget-modal__hint">
              Applies monthly across all months. You can adjust your limit whenever plans change.
            </p>
            {errors.limitAmount && <p className="budget-modal__error">{errors.limitAmount}</p>}
          </div>

          <div className="budget-modal__field">
            <label htmlFor="budget-alert-threshold">Alert Threshold (%)</label>
            <select
              id="budget-alert-threshold"
              name="alertThresholdPct"
              value={alertThresholdPct}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.alertThresholdPct)}
              onChange={(event) => {
                setAlertThresholdPct(event.target.value);
                if (errors.alertThresholdPct) {
                  setErrors((prev) => ({ ...prev, alertThresholdPct: undefined }));
                }
              }}
            >
              {ALERT_THRESHOLD_OPTIONS.map((pct) => (
                <option key={pct} value={String(pct)}>
                  {pct === 80 ? "80% (Default)" : `${pct}%`}
                </option>
              ))}
            </select>
            <p className="budget-modal__hint">
              Show a warning when spending reaches this percentage of your monthly limit (10%
              steps).
            </p>
            {errors.alertThresholdPct && (
              <p className="budget-modal__error">{errors.alertThresholdPct}</p>
            )}
          </div>

          <div className="budget-modal__footer">
            {editingBudget && onDelete && (
              <button
                type="button"
                className="budget-btn budget-btn--danger"
                disabled={isSubmitting}
                onClick={handleDelete}
              >
                Delete Limit
              </button>
            )}

            <div className="budget-modal__actions">
              <button
                type="button"
                className="budget-btn budget-btn--secondary"
                disabled={isSubmitting}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="budget-btn budget-btn--primary"
                disabled={isSubmitting || categories.length === 0}
              >
                {isSubmitting ? "Saving..." : "Save Budget"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
