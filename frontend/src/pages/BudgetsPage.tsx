import { useEffect, useState } from "react";

import { BudgetLimitModal } from "../components/budgets/BudgetLimitModal";
import { AppLayout } from "../components/layout/AppLayout";
import {
  deleteBudget,
  getExpenseCategories,
  getMonthlyBudgets,
  upsertBudget,
} from "../services/budgetService";
import type {
  BudgetItem,
  CategoryItem,
  MonthlyBudgetsOverview,
  UpsertBudgetPayload,
} from "../types/budget";
import {
  formatAmountRon,
  formatMonthLabel,
  getCurrentYearMonth,
  getRemainingDaysInMonth,
  shiftYearMonth,
} from "../utils/budget";
import "./BudgetsPage.css";

function getBadgeText(budget: BudgetItem): string {
  const threshold = budget.alert_threshold_pct ?? 80;
  if (budget.alert_level === "warning_80") {
    return `${threshold}% limit reached`;
  }
  if (budget.alert_level === "exceeded") {
    const remaining = Number(budget.remaining_amount);
    if (remaining < 0) {
      return `Limit Reached (+${formatAmountRon(Math.abs(remaining))} RON)`;
    }
    return "100% · Limit reached";
  }
  return "✓ On Track";
}

function getCardHelperCopy(budget: BudgetItem): { primary: string; secondary: string } {
  const remaining = Number(budget.remaining_amount);
  const threshold = budget.alert_threshold_pct ?? 80;

  if (budget.alert_level === "exceeded") {
    return {
      primary: "Limit exceeded. Rebalance with other savings.",
      secondary: `Alert threshold was ${threshold}%. A small adjustment can bring things back in balance.`,
    };
  }
  if (budget.alert_level === "warning_80") {
    return {
      primary: `${formatAmountRon(remaining)} RON remaining. Reached ${threshold}% alert threshold.`,
      secondary: "Room for a few more planned expenses.",
    };
  }
  return {
    primary: `${formatAmountRon(remaining)} RON left`,
    secondary: `Alert configured at ${threshold}% of limit.`,
  };
}

function getOverallAlertLevel(percentage: number): "under_80" | "warning_80" | "exceeded" {
  if (percentage >= 100) {
    return "exceeded";
  }
  if (percentage >= 80) {
    return "warning_80";
  }
  return "under_80";
}

export function BudgetsPage() {
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentYearMonth());
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);
  const [overview, setOverview] = useState<MonthlyBudgetsOverview | null>(null);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingBudget, setEditingBudget] = useState<BudgetItem | null>(null);

  const isLoading = loadedMonth !== selectedMonth && errorMessage === null;

  useEffect(() => {
    let active = true;

    Promise.all([getMonthlyBudgets(selectedMonth), getExpenseCategories()])
      .then(([budgetsRes, categoriesRes]) => {
        if (!active) {
          return;
        }
        setOverview(budgetsRes);
        setCategories(categoriesRes);
        setErrorMessage(null);
        setLoadedMonth(selectedMonth);
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setErrorMessage(error instanceof Error ? error.message : "Failed to load monthly budgets.");
        setLoadedMonth(selectedMonth);
      });

    return () => {
      active = false;
    };
  }, [selectedMonth, reloadToken]);

  const triggerReload = (targetMonth: string = selectedMonth) => {
    setErrorMessage(null);
    setLoadedMonth(null);
    if (targetMonth !== selectedMonth) {
      setSelectedMonth(targetMonth);
    } else {
      setReloadToken((prev) => prev + 1);
    }
  };

  const openCreateModal = () => {
    setEditingBudget(null);
    setIsModalOpen(true);
  };

  const openEditModal = (budget: BudgetItem) => {
    setEditingBudget(budget);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingBudget(null);
  };

  const handleSaveBudget = async (payload: UpsertBudgetPayload) => {
    await upsertBudget(payload);
    closeModal();
    triggerReload(selectedMonth);
  };

  const handleDeleteBudget = async (budgetId: number) => {
    await deleteBudget(budgetId);
    closeModal();
    triggerReload(selectedMonth);
  };

  const remainingDays = getRemainingDaysInMonth(selectedMonth);
  const totalRemaining = overview ? Number(overview.total_remaining) : 0;
  const overallLevel = overview ? getOverallAlertLevel(overview.overall_percentage) : "under_80";

  const headerActions = (
    <>
      <div className="month-stepper" aria-label="Month selector">
        <button
          type="button"
          className="month-stepper__btn"
          aria-label="Previous month"
          onClick={() => triggerReload(shiftYearMonth(selectedMonth, -1))}
        >
          &lsaquo;
        </button>
        <span className="month-stepper__label">{formatMonthLabel(selectedMonth)}</span>
        <button
          type="button"
          className="month-stepper__btn"
          aria-label="Next month"
          onClick={() => triggerReload(shiftYearMonth(selectedMonth, 1))}
        >
          &rsaquo;
        </button>
      </div>

      <button type="button" className="budgets-primary-btn" onClick={openCreateModal}>
        + Set Budget Limit
      </button>
    </>
  );

  return (
    <AppLayout
      title="Monthly Budgets"
      subtitle="A little planning. More room for what matters."
      headerActions={headerActions}
    >
      {errorMessage && (
        <div className="budgets-error-banner" role="alert">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="budget-btn budget-btn--secondary"
            onClick={() => triggerReload(selectedMonth)}
          >
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <section className="budgets-state-card" role="status" aria-live="polite">
          <p>Loading monthly budgets...</p>
        </section>
      ) : overview && overview.budgets.length === 0 ? (
        <section className="budgets-state-card">
          <h3>No category limits set yet</h3>
          <p>
            Set a monthly spending limit on an expense category to track progress across months and
            get constructive 80% alerts.
          </p>
          <button type="button" className="budgets-primary-btn" onClick={openCreateModal}>
            + Set Your First Budget
          </button>
        </section>
      ) : (
        overview && (
          <>
            <section className="budgets-overview-card" aria-label="Monthly budget overview">
              <div className="budgets-overview-card__top">
                <div>
                  <p className="budgets-overview-card__eyebrow">Your month at a glance</p>
                  <p className="budgets-overview-card__headline">
                    <strong>{formatAmountRon(overview.total_spent)} RON</strong> spent of{" "}
                    {formatAmountRon(overview.total_limit)} RON limit (
                    {Math.round(overview.overall_percentage)}%)
                  </p>
                </div>

                <div className="budgets-overview-card__remaining">
                  <p className="budgets-overview-card__remaining-value">
                    {totalRemaining >= 0
                      ? `${formatAmountRon(totalRemaining)} RON`
                      : `-${formatAmountRon(Math.abs(totalRemaining))} RON`}
                  </p>
                  <p className="budgets-overview-card__remaining-sub">
                    {remainingDays !== null
                      ? `remaining for ${remainingDays} ${remainingDays === 1 ? "day" : "days"}`
                      : `for ${formatMonthLabel(selectedMonth)}`}
                  </p>
                </div>
              </div>

              <div className="budgets-progress-track">
                <div
                  className={`budgets-progress-fill budgets-progress-fill--${overallLevel}`}
                  style={{ width: `${Math.min(100, Math.max(0, overview.overall_percentage))}%` }}
                />
              </div>

              <div className="budgets-overview-card__footer">
                <span>{formatAmountRon(overview.total_limit)} RON in category limits</span>
                <span>Small adjustments keep your plan flexible.</span>
              </div>
            </section>

            <section aria-label="Category budgets">
              <div className="budgets-section-header">
                <div className="budgets-section-header__title-wrap">
                  <h3 className="budgets-section-header__title">Category budgets</h3>
                  <span className="budgets-section-header__count">
                    {overview.budgets.length}{" "}
                    {overview.budgets.length === 1 ? "category" : "categories"}
                  </span>
                </div>

                <div className="budgets-legend" aria-hidden="true">
                  <span className="budgets-legend__item">
                    <span className="budgets-legend__dot budgets-legend__dot--under_80" />
                    Below threshold
                  </span>
                  <span className="budgets-legend__item">
                    <span className="budgets-legend__dot budgets-legend__dot--warning_80" />
                    Alert threshold&ndash;99%
                  </span>
                  <span className="budgets-legend__item">
                    <span className="budgets-legend__dot budgets-legend__dot--exceeded" />
                    100% or more
                  </span>
                </div>
              </div>

              <div className="budgets-grid">
                {overview.budgets.map((budget) => {
                  const helperCopy = getCardHelperCopy(budget);
                  const fillWidth = Math.min(100, Math.max(0, budget.percentage_used));

                  return (
                    <article key={budget.id} className="budget-card">
                      <div className="budget-card__top">
                        <h4 className="budget-card__category">{budget.category_name}</h4>
                        <span
                          className={`budget-card__badge budget-card__badge--${budget.alert_level}`}
                        >
                          {getBadgeText(budget)}
                        </span>
                      </div>

                      <div className="budget-card__amounts">
                        <p className="budget-card__spent">
                          <strong>{formatAmountRon(budget.spent_amount)}</strong> /{" "}
                          {formatAmountRon(budget.limit_amount)} RON
                        </p>
                        <span
                          className={`budget-card__pct budget-card__pct--${budget.alert_level}`}
                        >
                          {Math.round(budget.percentage_used)}%
                        </span>
                      </div>

                      <div className="budgets-progress-track">
                        <div
                          className={`budgets-progress-fill budgets-progress-fill--${budget.alert_level}`}
                          style={{ width: `${fillWidth}%` }}
                        />
                      </div>

                      <div>
                        <p className="budget-card__copy-primary">{helperCopy.primary}</p>
                        <p className="budget-card__copy-secondary">{helperCopy.secondary}</p>
                      </div>

                      <div className="budget-card__actions">
                        <button
                          type="button"
                          className="budget-card__link-btn"
                          onClick={() => openEditModal(budget)}
                        >
                          Edit Limit
                        </button>
                        <button
                          type="button"
                          className="budget-card__link-btn budget-card__link-btn--danger"
                          onClick={() => void handleDeleteBudget(budget.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        )
      )}

      {isModalOpen && (
        <BudgetLimitModal
          key={`${editingBudget?.id ?? "new"}-${selectedMonth}`}
          isOpen={isModalOpen}
          month={selectedMonth}
          categories={categories}
          editingBudget={editingBudget}
          onClose={closeModal}
          onSave={handleSaveBudget}
          onDelete={handleDeleteBudget}
        />
      )}
    </AppLayout>
  );
}
