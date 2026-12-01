import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";

import type {
  CategoryItem,
  CategoryType,
  CreateTransactionPayload,
  TransactionItem,
} from "../../types/transaction";
import { getTodayDateString } from "../../utils/transaction";
import "./TransactionModal.css";

export interface TransactionModalProps {
  isOpen: boolean;
  categories: CategoryItem[];
  editingTransaction: TransactionItem | null;
  onClose: () => void;
  onSave: (payload: CreateTransactionPayload) => Promise<void>;
}

interface TransactionFormErrors {
  amount?: string;
  categoryId?: string;
  transactionDate?: string;
  description?: string;
}

function validateTransactionForm(
  amount: string,
  categoryId: string,
  transactionDate: string,
  description: string,
): TransactionFormErrors {
  const errors: TransactionFormErrors = {};

  const trimmedAmount = amount.trim();
  if (!trimmedAmount) {
    errors.amount = "Amount is required.";
  } else {
    const parsed = Number(trimmedAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      errors.amount = "Amount must be greater than 0.";
    } else if (!/^\d{1,10}(\.\d{1,2})?$/.test(trimmedAmount)) {
      errors.amount = "Use up to 2 decimal places (max 10 digits).";
    }
  }

  if (!categoryId) {
    errors.categoryId = "Please select a category.";
  }

  if (!transactionDate) {
    errors.transactionDate = "Date is required.";
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(transactionDate)) {
    errors.transactionDate = "Please enter a valid date.";
  }

  if (description.trim().length > 255) {
    errors.description = "Description cannot exceed 255 characters.";
  }

  return errors;
}

export function TransactionModal({
  isOpen,
  categories,
  editingTransaction,
  onClose,
  onSave,
}: TransactionModalProps) {
  const initialType: CategoryType = editingTransaction
    ? editingTransaction.category.type
    : "expense";
  const initialCategoriesForType = categories.filter((category) => category.type === initialType);
  const initialCategoryId = editingTransaction
    ? String(editingTransaction.category_id)
    : initialCategoriesForType[0]
      ? String(initialCategoriesForType[0].id)
      : "";

  const [transactionType, setTransactionType] = useState<CategoryType>(initialType);
  const [amount, setAmount] = useState<string>(
    editingTransaction ? String(Number(editingTransaction.amount)) : "",
  );
  const [categoryId, setCategoryId] = useState<string>(initialCategoryId);
  const [transactionDate, setTransactionDate] = useState<string>(
    editingTransaction ? editingTransaction.transaction_date : getTodayDateString(),
  );
  const [description, setDescription] = useState<string>(editingTransaction?.description ?? "");
  const [errors, setErrors] = useState<TransactionFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const amountInputRef = useRef<HTMLInputElement | null>(null);

  const filteredCategories = useMemo(
    () => categories.filter((category) => category.type === transactionType),
    [categories, transactionType],
  );

  useEffect(() => {
    if (isOpen) {
      amountInputRef.current?.focus();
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

  const handleTypeChange = (nextType: CategoryType) => {
    if (nextType === transactionType || isSubmitting) {
      return;
    }
    setTransactionType(nextType);
    const nextCategories = categories.filter((category) => category.type === nextType);
    setCategoryId(nextCategories[0] ? String(nextCategories[0].id) : "");
    if (errors.categoryId) {
      setErrors((prev) => ({ ...prev, categoryId: undefined }));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const validationErrors = validateTransactionForm(
      amount,
      categoryId,
      transactionDate,
      description,
    );
    setErrors(validationErrors);
    setServerError(null);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const trimmedDescription = description.trim();
      await onSave({
        category_id: Number(categoryId),
        amount: Number(amount.trim()).toFixed(2),
        transaction_date: transactionDate,
        description: trimmedDescription ? trimmedDescription : null,
      });
    } catch (error: unknown) {
      setServerError(
        error instanceof Error ? error.message : "Failed to save transaction. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="tx-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="tx-modal">
        <header className="tx-modal__header">
          <div>
            <h3 id="tx-modal-title" className="tx-modal__title">
              {editingTransaction ? "Edit Transaction" : "Add Transaction"}
            </h3>
            <p className="tx-modal__subtitle">
              {editingTransaction
                ? "Update the details of your recorded transaction."
                : "Log an expense or income in seconds."}
            </p>
          </div>
          <button
            type="button"
            className="tx-modal__close"
            aria-label="Close modal"
            disabled={isSubmitting}
            onClick={onClose}
          >
            &times;
          </button>
        </header>

        <form className="tx-modal__form" onSubmit={handleSubmit} noValidate>
          {serverError && (
            <div className="tx-modal__alert" role="alert">
              {serverError}
            </div>
          )}

          <div className="tx-modal__field">
            <span className="tx-modal__label" id="tx-type-label">
              Type
            </span>
            <div className="tx-type-toggle" role="group" aria-labelledby="tx-type-label">
              <button
                type="button"
                className={`tx-type-toggle__btn${
                  transactionType === "expense" ? " tx-type-toggle__btn--expense-active" : ""
                }`}
                aria-pressed={transactionType === "expense"}
                disabled={isSubmitting}
                onClick={() => handleTypeChange("expense")}
              >
                Expense
              </button>
              <button
                type="button"
                className={`tx-type-toggle__btn${
                  transactionType === "income" ? " tx-type-toggle__btn--income-active" : ""
                }`}
                aria-pressed={transactionType === "income"}
                disabled={isSubmitting}
                onClick={() => handleTypeChange("income")}
              >
                Income
              </button>
            </div>
          </div>

          <div className="tx-modal__row">
            <div className="tx-modal__field">
              <label htmlFor="tx-amount">Amount (RON)</label>
              <div className="tx-modal__amount-wrap">
                <input
                  ref={amountInputRef}
                  id="tx-amount"
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="0.00"
                  value={amount}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.amount)}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    if (errors.amount) {
                      setErrors((prev) => ({ ...prev, amount: undefined }));
                    }
                  }}
                />
                <span className="tx-modal__currency">RON</span>
              </div>
              {errors.amount && <p className="tx-modal__error">{errors.amount}</p>}
            </div>

            <div className="tx-modal__field">
              <label htmlFor="tx-date">Date</label>
              <input
                id="tx-date"
                name="transactionDate"
                type="date"
                value={transactionDate}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.transactionDate)}
                onChange={(event) => {
                  setTransactionDate(event.target.value);
                  if (errors.transactionDate) {
                    setErrors((prev) => ({ ...prev, transactionDate: undefined }));
                  }
                }}
              />
              {errors.transactionDate && (
                <p className="tx-modal__error">{errors.transactionDate}</p>
              )}
            </div>
          </div>

          <div className="tx-modal__field">
            <label htmlFor="tx-category">Category</label>
            <select
              id="tx-category"
              name="categoryId"
              value={categoryId}
              disabled={isSubmitting || filteredCategories.length === 0}
              aria-invalid={Boolean(errors.categoryId)}
              onChange={(event) => {
                setCategoryId(event.target.value);
                if (errors.categoryId) {
                  setErrors((prev) => ({ ...prev, categoryId: undefined }));
                }
              }}
            >
              {filteredCategories.length === 0 ? (
                <option value="">No categories available</option>
              ) : (
                filteredCategories.map((category) => (
                  <option key={category.id} value={String(category.id)}>
                    {category.name}
                  </option>
                ))
              )}
            </select>
            {errors.categoryId && <p className="tx-modal__error">{errors.categoryId}</p>}
          </div>

          <div className="tx-modal__field">
            <label htmlFor="tx-description">
              Description / Note <span className="tx-modal__optional">(optional)</span>
            </label>
            <input
              id="tx-description"
              name="description"
              type="text"
              maxLength={255}
              placeholder="e.g., Grocery shopping - Lidl"
              value={description}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.description)}
              onChange={(event) => {
                setDescription(event.target.value);
                if (errors.description) {
                  setErrors((prev) => ({ ...prev, description: undefined }));
                }
              }}
            />
            {errors.description && <p className="tx-modal__error">{errors.description}</p>}
          </div>

          <div className="tx-modal__footer">
            <button
              type="button"
              className="tx-btn tx-btn--secondary"
              disabled={isSubmitting}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="tx-btn tx-btn--primary"
              disabled={isSubmitting || filteredCategories.length === 0}
            >
              {isSubmitting
                ? "Saving..."
                : editingTransaction
                  ? "Save Changes"
                  : "Save Transaction"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
