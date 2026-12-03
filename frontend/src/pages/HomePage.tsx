import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { BudgetAlertsBanner, BudgetAlertsBell } from "../components/dashboard/BudgetAlertsBanner";
import { BudgetProgressCard } from "../components/dashboard/BudgetProgressCard";
import { SavingsGoalModal } from "../components/dashboard/SavingsGoalModal";
import { SavingsGoalsCard } from "../components/dashboard/SavingsGoalsCard";
import { SpendingAnalyticsCard } from "../components/dashboard/SpendingAnalyticsCard";
import { AppLayout } from "../components/layout/AppLayout";
import { TransactionModal } from "../components/transactions/TransactionModal";
import { useAuth } from "../hooks/useAuth";
import { getDashboardOverview } from "../services/dashboardService";
import {
  contributeToSavingsGoal,
  createSavingsGoal,
  deleteSavingsGoal,
  updateSavingsGoal,
} from "../services/savingsGoalService";
import { createTransaction, getCategories } from "../services/transactionService";
import type { CategoryItem } from "../types/budget";
import type {
  CreateSavingsGoalPayload,
  DashboardOverviewResponse,
  SavingsGoalItem,
  UpdateSavingsGoalPayload,
} from "../types/dashboard";
import type { CreateTransactionPayload, TransactionItem } from "../types/transaction";
import {
  formatAmountRon,
  formatMonthLabel,
  getCurrentYearMonth,
  shiftYearMonth,
} from "../utils/budget";
import {
  buildCategoryColorMap,
  formatIncomeSourcesSubtitle,
  formatRelativeTransactionDate,
  formatShortMonthLabel,
  toNumberSafe,
} from "../utils/dashboard";
import "./HomePage.css";

function isValidDashboardPayload(payload: unknown): payload is DashboardOverviewResponse {
  if (!payload || typeof payload !== "object") {
    return false;
  }
  const candidate = payload as Partial<DashboardOverviewResponse>;
  return Boolean(
    candidate.summary &&
    candidate.budget_summary &&
    candidate.savings_goals &&
    Array.isArray(candidate.category_breakdown) &&
    Array.isArray(candidate.monthly_trends) &&
    Array.isArray(candidate.recent_transactions),
  );
}

function IncomeArrowIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="7" y1="17" x2="17" y2="7" />
      <polyline points="7 7 17 7 17 17" />
    </svg>
  );
}

function ExpenseArrowIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="17" y1="7" x2="7" y2="17" />
      <polyline points="17 17 7 17 7 7" />
    </svg>
  );
}

function WalletIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2Z" />
      <path d="M16 14h2" />
      <path d="M4 7V5a2 2 0 0 1 2-2h10" />
    </svg>
  );
}

function CsvIcon() {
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
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="12" y1="18" x2="12" y2="12" />
      <polyline points="9 15 12 12 15 15" />
    </svg>
  );
}

function BookIcon() {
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
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

function TransactionBadgeIcon({ type }: { type: TransactionItem["category"]["type"] }) {
  return type === "income" ? <IncomeArrowIcon /> : <ExpenseArrowIcon />;
}

export function HomePage() {
  const { refreshUser } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentYearMonth());
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);
  const [dashboard, setDashboard] = useState<DashboardOverviewResponse | null>(null);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoalItem | null>(null);
  const [isTipExpanded, setIsTipExpanded] = useState(false);

  const isLoading = loadedMonth !== selectedMonth && errorMessage === null;
  const currentYearMonth = getCurrentYearMonth();
  const monthPrefix = selectedMonth === currentYearMonth ? "Current Month" : "Viewing Month";

  useEffect(() => {
    let active = true;

    Promise.all([getDashboardOverview(selectedMonth), getCategories().catch(() => [])])
      .then(([dashboardRes, categoriesRes]) => {
        if (!active) {
          return;
        }
        if (isValidDashboardPayload(dashboardRes)) {
          setDashboard(dashboardRes);
          setErrorMessage(null);
        } else {
          setDashboard(null);
          setErrorMessage("Unable to load dashboard summary.");
        }
        if (Array.isArray(categoriesRes)) {
          setCategories(categoriesRes);
        }
        setLoadedMonth(selectedMonth);
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setErrorMessage(error instanceof Error ? error.message : "Failed to load dashboard.");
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

  const handleCreateTransaction = async (payload: CreateTransactionPayload) => {
    await createTransaction(payload);
    setIsTxModalOpen(false);
    triggerReload(selectedMonth);
    void refreshUser();
  };

  const openCreateGoalModal = () => {
    setEditingGoal(null);
    setIsGoalModalOpen(true);
  };

  const openEditGoalModal = (goal: SavingsGoalItem) => {
    setEditingGoal(goal);
    setIsGoalModalOpen(true);
  };

  const closeGoalModal = () => {
    setIsGoalModalOpen(false);
    setEditingGoal(null);
  };

  const handleCreateGoal = async (payload: CreateSavingsGoalPayload) => {
    await createSavingsGoal(payload);
    closeGoalModal();
    triggerReload(selectedMonth);
  };

  const handleUpdateGoal = async (goalId: number, payload: UpdateSavingsGoalPayload) => {
    await updateSavingsGoal(goalId, payload);
    closeGoalModal();
    triggerReload(selectedMonth);
  };

  const handleContributeGoal = async (goalId: number, amount: string) => {
    await contributeToSavingsGoal(goalId, { amount });
    triggerReload(selectedMonth);
  };

  const handleDeleteGoal = async (goalId: number) => {
    await deleteSavingsGoal(goalId);
    closeGoalModal();
    triggerReload(selectedMonth);
  };

  const alerts = dashboard?.budget_summary.alerts ?? [];
  const categoryColorMap = useMemo(
    () =>
      buildCategoryColorMap(
        dashboard?.category_breakdown ?? [],
        dashboard?.budget_summary.budgets ?? [],
      ),
    [dashboard],
  );

  const headerActions = (
    <>
      <div className="dash-month-stepper" aria-label="Dashboard month selector">
        <button
          type="button"
          className="dash-month-stepper__btn"
          aria-label="Previous month"
          onClick={() => triggerReload(shiftYearMonth(selectedMonth, -1))}
        >
          &lsaquo;
        </button>
        <span className="dash-month-stepper__label">
          {formatShortMonthLabel(selectedMonth)} {selectedMonth.slice(0, 4)}
        </span>
        <button
          type="button"
          className="dash-month-stepper__btn"
          aria-label="Next month"
          onClick={() => triggerReload(shiftYearMonth(selectedMonth, 1))}
        >
          &rsaquo;
        </button>
      </div>

      <Link to="/transactions" className="dash-btn dash-btn--secondary">
        <CsvIcon />
        <span>Import CSV</span>
      </Link>

      <button
        type="button"
        className="dash-btn dash-btn--primary"
        onClick={() => setIsTxModalOpen(true)}
      >
        + Add Transaction
      </button>

      <BudgetAlertsBell alerts={alerts} />
    </>
  );

  const summary = dashboard?.summary;
  const balanceNumeric = summary ? toNumberSafe(summary.current_balance) : 0;
  const incomeNumeric = summary ? toNumberSafe(summary.total_income) : 0;
  const formattedBalance =
    balanceNumeric < 0
      ? `-${formatAmountRon(Math.abs(balanceNumeric))} RON`
      : `${formatAmountRon(balanceNumeric)} RON`;
  const balanceSubtitle =
    incomeNumeric > 0
      ? `${Math.round(summary?.savings_rate_pct ?? 0)}% of this month's income`
      : "Add income to track savings rate";

  return (
    <AppLayout
      title="Overview"
      subtitle={`${monthPrefix} · ${formatMonthLabel(selectedMonth)}`}
      headerActions={headerActions}
    >
      <div className="dashboard-content">
        {errorMessage && (
          <div className="dashboard-error-banner" role="alert">
            <span>{errorMessage}</span>
            <button
              type="button"
              className="dash-btn dash-btn--secondary"
              onClick={() => triggerReload(selectedMonth)}
            >
              Retry
            </button>
          </div>
        )}

        {isLoading ? (
          <section className="dashboard-loading" role="status" aria-live="polite">
            <div className="dashboard-kpi-grid">
              <div className="dashboard-skeleton-card" />
              <div className="dashboard-skeleton-card" />
              <div className="dashboard-skeleton-card dashboard-skeleton-card--dark" />
            </div>
            <p className="dashboard-loading__text">Loading your financial overview...</p>
          </section>
        ) : (
          dashboard &&
          summary && (
            <>
              <BudgetAlertsBanner alerts={alerts} />

              <section className="dashboard-kpi-grid" aria-label="Monthly summary">
                <article className="kpi-card">
                  <div className="kpi-card__top">
                    <span className="kpi-card__icon kpi-card__icon--income">
                      <IncomeArrowIcon />
                    </span>
                    <span className="kpi-card__label">Total Income</span>
                  </div>
                  <p className="kpi-card__value">{formatAmountRon(summary.total_income)} RON</p>
                  <p className="kpi-card__sub">
                    {formatIncomeSourcesSubtitle(
                      summary.top_income_categories,
                      summary.income_transaction_count,
                    )}
                  </p>
                </article>

                <article className="kpi-card">
                  <div className="kpi-card__top">
                    <span className="kpi-card__icon kpi-card__icon--spent">
                      <ExpenseArrowIcon />
                    </span>
                    <span className="kpi-card__label">Total Spent</span>
                  </div>
                  <p className="kpi-card__value">{formatAmountRon(summary.total_spent)} RON</p>
                  <p className="kpi-card__sub">
                    {summary.expense_category_count > 0
                      ? `Across ${summary.expense_category_count} ${
                          summary.expense_category_count === 1 ? "category" : "categories"
                        }`
                      : "No expenses logged this month"}
                  </p>
                </article>

                <article className="kpi-card kpi-card--balance">
                  <div className="kpi-card__top">
                    <span className="kpi-card__icon kpi-card__icon--balance">
                      <WalletIcon />
                    </span>
                    <span className="kpi-card__label">Current Balance / Saved</span>
                  </div>
                  <p className="kpi-card__value">{formattedBalance}</p>
                  <p className="kpi-card__sub">{balanceSubtitle}</p>
                </article>
              </section>

              <div className="dashboard-middle-grid">
                <SpendingAnalyticsCard
                  totalSpent={summary.total_spent}
                  categoryBreakdown={dashboard.category_breakdown}
                  monthlyTrends={dashboard.monthly_trends}
                  categoryColorMap={categoryColorMap}
                />

                <div className="dashboard-right-stack">
                  <BudgetProgressCard
                    budgetSummary={dashboard.budget_summary}
                    categoryColorMap={categoryColorMap}
                  />

                  <SavingsGoalsCard
                    savingsGoals={dashboard.savings_goals}
                    onAddGoal={openCreateGoalModal}
                    onEditGoal={openEditGoalModal}
                    onContributeGoal={handleContributeGoal}
                    onDeleteGoal={handleDeleteGoal}
                  />
                </div>
              </div>

              <div className="dashboard-bottom-grid">
                <section className="recent-tx-card" aria-label="Recent transactions">
                  <header className="recent-tx-card__header">
                    <h3 className="recent-tx-card__title">Recent transactions</h3>
                    <Link to="/transactions" className="recent-tx-card__link">
                      View all
                    </Link>
                  </header>

                  {dashboard.recent_transactions.length === 0 ? (
                    <div className="recent-tx-card__empty">
                      <p>No transactions recorded for {formatMonthLabel(selectedMonth)} yet.</p>
                      <button
                        type="button"
                        className="dash-btn dash-btn--secondary"
                        onClick={() => setIsTxModalOpen(true)}
                      >
                        + Add Transaction
                      </button>
                    </div>
                  ) : (
                    <ul className="recent-tx-list">
                      {dashboard.recent_transactions.map((tx) => {
                        const isIncome = tx.category.type === "income";
                        const amountText = `${isIncome ? "+" : "-"}${formatAmountRon(tx.amount)} RON`;

                        return (
                          <li key={tx.id} className="recent-tx-row">
                            <div className="recent-tx-row__left">
                              <span
                                className={`recent-tx-row__icon${
                                  isIncome ? " recent-tx-row__icon--income" : ""
                                }`}
                              >
                                <TransactionBadgeIcon type={tx.category.type} />
                              </span>
                              <div className="recent-tx-row__meta">
                                <span className="recent-tx-row__title">
                                  {tx.description || tx.category.name}
                                </span>
                                <span className="recent-tx-row__sub">
                                  {tx.category.name} &middot;{" "}
                                  {formatRelativeTransactionDate(tx.transaction_date)}
                                </span>
                              </div>
                            </div>

                            <span
                              className={`recent-tx-row__amount${
                                isIncome ? " recent-tx-row__amount--income" : ""
                              }`}
                            >
                              {amountText}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                <section className="education-card" aria-label="Financial education">
                  <header className="education-card__header">
                    <h3 className="education-card__title">Financial education</h3>
                    <span className="education-card__pill">3 min read</span>
                  </header>

                  <h4 className="education-card__headline">
                    Why the 50/30/20 rule works for students
                  </h4>
                  <p className="education-card__body">
                    Split your income into needs, wants, and savings. It keeps spending visible,
                    makes budgeting feel less strict, and helps you build a safety net without
                    sacrificing small treats.
                  </p>

                  {isTipExpanded && (
                    <ul className="education-card__tips">
                      <li>
                        <strong>50% Needs:</strong> dorm rent, groceries, utilities, and transit.
                      </li>
                      <li>
                        <strong>30% Wants:</strong> dining out, subscriptions, and social plans.
                      </li>
                      <li>
                        <strong>20% Savings:</strong> automate contributions toward your top goal.
                      </li>
                    </ul>
                  )}

                  <button
                    type="button"
                    className="education-card__action"
                    aria-expanded={isTipExpanded}
                    onClick={() => setIsTipExpanded((prev) => !prev)}
                  >
                    <BookIcon />
                    <span>{isTipExpanded ? "Hide breakdown" : "Read quick guide"}</span>
                  </button>
                </section>
              </div>
            </>
          )
        )}
      </div>

      {isTxModalOpen && (
        <TransactionModal
          isOpen={isTxModalOpen}
          categories={categories}
          editingTransaction={null}
          onClose={() => setIsTxModalOpen(false)}
          onSave={handleCreateTransaction}
        />
      )}

      {isGoalModalOpen && (
        <SavingsGoalModal
          key={editingGoal?.id ?? "new-goal"}
          isOpen={isGoalModalOpen}
          editingGoal={editingGoal}
          onClose={closeGoalModal}
          onCreate={handleCreateGoal}
          onUpdate={handleUpdateGoal}
          onDelete={handleDeleteGoal}
        />
      )}
    </AppLayout>
  );
}
