import { Link } from "react-router-dom";

import type { BudgetItem } from "../../types/budget";
import type { DashboardBudgetSummary } from "../../types/dashboard";
import { formatAmountRon } from "../../utils/budget";
import { formatBudgetStatusPill, getCategoryColor } from "../../utils/dashboard";
import "./BudgetProgressCard.css";

export interface BudgetProgressCardProps {
  budgetSummary: DashboardBudgetSummary;
  categoryColorMap?: Record<number, string>;
}

function getProgressBarColor(
  budget: BudgetItem,
  categoryColorMap?: Record<number, string>,
): string {
  if (budget.alert_level === "exceeded") {
    return "#ef6436";
  }
  if (budget.alert_level === "warning_80") {
    return "#d97706";
  }
  return categoryColorMap?.[budget.category_id] ?? getCategoryColor(budget.category_name);
}

function getAlertBadgeLabel(budget: BudgetItem): string | null {
  if (budget.alert_level === "exceeded") {
    return "Limit reached";
  }
  if (budget.alert_level === "warning_80") {
    return `${budget.alert_threshold_pct ?? 80}% warning`;
  }
  return null;
}

export function BudgetProgressCard({ budgetSummary, categoryColorMap }: BudgetProgressCardProps) {
  const { budgets, on_track_count, warning_count, exceeded_count } = budgetSummary;
  const statusPill = formatBudgetStatusPill(
    on_track_count,
    warning_count,
    exceeded_count,
    budgets.length,
  );
  const hasAlert = warning_count > 0 || exceeded_count > 0;

  return (
    <section className="budget-progress-card" aria-label="Budget progress">
      <header className="budget-progress-card__header">
        <h3 className="budget-progress-card__title">Budget progress</h3>
        <span
          className={`budget-progress-card__pill${
            hasAlert ? " budget-progress-card__pill--alert" : ""
          }`}
        >
          {statusPill}
        </span>
      </header>

      {budgets.length === 0 ? (
        <div className="budget-progress-card__empty">
          <p>No monthly category limits configured yet.</p>
          <Link to="/budgets" className="budget-progress-card__cta">
            Set budget limits
          </Link>
        </div>
      ) : (
        <>
          <ul className="budget-progress-list">
            {budgets.slice(0, 6).map((budget) => {
              const fillWidth = Math.min(100, Math.max(0, budget.percentage_used));
              const badgeLabel = getAlertBadgeLabel(budget);
              const barColor = getProgressBarColor(budget, categoryColorMap);

              return (
                <li key={budget.id} className="budget-progress-row">
                  <div className="budget-progress-row__top">
                    <span className="budget-progress-row__name-wrap">
                      <span className="budget-progress-row__name">{budget.category_name}</span>
                      {badgeLabel && (
                        <span
                          className={`budget-progress-row__badge budget-progress-row__badge--${budget.alert_level}`}
                        >
                          {badgeLabel}
                        </span>
                      )}
                    </span>
                    <span className="budget-progress-row__amounts">
                      <strong>{formatAmountRon(budget.spent_amount)}</strong> /{" "}
                      {formatAmountRon(budget.limit_amount)}
                    </span>
                  </div>

                  <div
                    className="budget-progress-row__track"
                    role="progressbar"
                    aria-label={`${budget.category_name} budget usage`}
                    aria-valuenow={Math.round(budget.percentage_used)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="budget-progress-row__fill"
                      style={{ width: `${fillWidth}%`, backgroundColor: barColor }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          <footer className="budget-progress-card__footer">
            <Link to="/budgets" className="budget-progress-card__link">
              Manage budgets &rarr;
            </Link>
          </footer>
        </>
      )}
    </section>
  );
}
