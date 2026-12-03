import { type FormEvent, useState } from "react";

import type { DashboardSavingsGoalsSummary, SavingsGoalItem } from "../../types/dashboard";
import { formatAmountRon } from "../../utils/budget";
import { formatGoalDeadline } from "../../utils/dashboard";
import "./SavingsGoalsCard.css";

export interface SavingsGoalsCardProps {
  savingsGoals: DashboardSavingsGoalsSummary;
  onAddGoal: () => void;
  onEditGoal: (goal: SavingsGoalItem) => void;
  onContributeGoal: (goalId: number, amount: string) => Promise<void>;
  onDeleteGoal: (goalId: number) => Promise<void>;
}

export function SavingsGoalsCard({
  savingsGoals,
  onAddGoal,
  onEditGoal,
  onContributeGoal,
  onDeleteGoal,
}: SavingsGoalsCardProps) {
  const [contributingGoalId, setContributingGoalId] = useState<number | null>(null);
  const [contributionAmount, setContributionAmount] = useState<string>("");
  const [contributionError, setContributionError] = useState<string | null>(null);
  const [busyGoalId, setBusyGoalId] = useState<number | null>(null);

  const openContribute = (goalId: number) => {
    setContributingGoalId((prev) => (prev === goalId ? null : goalId));
    setContributionAmount("");
    setContributionError(null);
  };

  const handleContributeSubmit = async (event: FormEvent<HTMLFormElement>, goalId: number) => {
    event.preventDefault();
    const trimmed = contributionAmount.trim();
    const parsed = Number(trimmed);
    if (!trimmed || !Number.isFinite(parsed) || parsed <= 0) {
      setContributionError("Enter an amount greater than 0.");
      return;
    }
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(trimmed)) {
      setContributionError("Use up to 2 decimal places.");
      return;
    }

    setBusyGoalId(goalId);
    setContributionError(null);
    try {
      await onContributeGoal(goalId, parsed.toFixed(2));
      setContributingGoalId(null);
      setContributionAmount("");
    } catch (error: unknown) {
      setContributionError(
        error instanceof Error ? error.message : "Failed to add contribution. Please try again.",
      );
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleDelete = async (goalId: number) => {
    setBusyGoalId(goalId);
    try {
      await onDeleteGoal(goalId);
    } finally {
      setBusyGoalId(null);
    }
  };

  const statusPillText =
    savingsGoals.goals.length === 0
      ? "0 active"
      : savingsGoals.achieved_count > 0
        ? `${savingsGoals.active_count} active · ${savingsGoals.achieved_count} achieved`
        : `${savingsGoals.active_count} active`;

  return (
    <section className="savings-goals-card" aria-label="Savings goals">
      <header className="savings-goals-card__header">
        <div className="savings-goals-card__title-wrap">
          <h3 className="savings-goals-card__title">Savings Goals</h3>
          <span className="savings-goals-card__pill">{statusPillText}</span>
        </div>

        <button type="button" className="savings-goals-card__add-btn" onClick={onAddGoal}>
          + New Goal
        </button>
      </header>

      {savingsGoals.goals.length === 0 ? (
        <div className="savings-goals-card__empty">
          <p>Start setting aside funds for an emergency buffer, laptop, or summer trip.</p>
          <button type="button" className="savings-goals-card__empty-cta" onClick={onAddGoal}>
            + Create First Goal
          </button>
        </div>
      ) : (
        <>
          <div className="savings-goals-card__overview">
            <span>
              <strong>{formatAmountRon(savingsGoals.total_saved)}</strong> /{" "}
              {formatAmountRon(savingsGoals.total_target)} RON saved
            </span>
            <span className="savings-goals-card__overview-pct">
              {Math.round(savingsGoals.overall_progress_pct)}%
            </span>
          </div>

          <ul className="savings-goals-list">
            {savingsGoals.goals.map((goal) => {
              const isAchieved = goal.status === "achieved";
              const isContributing = contributingGoalId === goal.id;
              const isBusy = busyGoalId === goal.id;
              const deadlineLabel = formatGoalDeadline(goal.deadline);
              const fillWidth = Math.min(100, Math.max(0, goal.progress_percentage));

              return (
                <li key={goal.id} className="savings-goal-item">
                  <div className="savings-goal-item__top">
                    <div className="savings-goal-item__meta">
                      <span className="savings-goal-item__name">{goal.name}</span>
                      {isAchieved && (
                        <span className="savings-goal-item__badge savings-goal-item__badge--achieved">
                          Achieved
                        </span>
                      )}
                      {deadlineLabel && (
                        <span className="savings-goal-item__deadline">Due {deadlineLabel}</span>
                      )}
                    </div>
                    <span className="savings-goal-item__pct">
                      {Math.round(goal.progress_percentage)}%
                    </span>
                  </div>

                  <div className="savings-goal-item__amounts">
                    <span>
                      <strong>{formatAmountRon(goal.saved_amount)}</strong> /{" "}
                      {formatAmountRon(goal.target_amount)} RON
                    </span>
                    {!isAchieved && (
                      <span className="savings-goal-item__remaining">
                        {formatAmountRon(goal.remaining_amount)} RON to go
                      </span>
                    )}
                  </div>

                  <div
                    className="savings-goal-item__track"
                    role="progressbar"
                    aria-label={`${goal.name} progress`}
                    aria-valuenow={Math.round(goal.progress_percentage)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={`savings-goal-item__fill${
                        isAchieved ? " savings-goal-item__fill--achieved" : ""
                      }`}
                      style={{ width: `${fillWidth}%` }}
                    />
                  </div>

                  <div className="savings-goal-item__actions">
                    <button
                      type="button"
                      className="savings-goal-item__action-btn savings-goal-item__action-btn--primary"
                      disabled={isBusy}
                      onClick={() => openContribute(goal.id)}
                    >
                      {isContributing ? "Close" : "+ Add Funds"}
                    </button>
                    <button
                      type="button"
                      className="savings-goal-item__action-btn"
                      disabled={isBusy}
                      onClick={() => onEditGoal(goal)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="savings-goal-item__action-btn savings-goal-item__action-btn--danger"
                      disabled={isBusy}
                      onClick={() => void handleDelete(goal.id)}
                    >
                      Delete
                    </button>
                  </div>

                  {isContributing && (
                    <form
                      className="savings-goal-contribute"
                      onSubmit={(event) => void handleContributeSubmit(event, goal.id)}
                      noValidate
                    >
                      <div className="savings-goal-contribute__row">
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          placeholder="Amount (RON)"
                          aria-label={`Contribution amount for ${goal.name}`}
                          value={contributionAmount}
                          disabled={isBusy}
                          onChange={(event) => {
                            setContributionAmount(event.target.value);
                            if (contributionError) {
                              setContributionError(null);
                            }
                          }}
                        />
                        <button
                          type="submit"
                          className="savings-goal-contribute__submit"
                          disabled={isBusy}
                        >
                          {isBusy ? "Saving..." : "Add"}
                        </button>
                      </div>
                      {contributionError && (
                        <p className="savings-goal-contribute__error" role="alert">
                          {contributionError}
                        </p>
                      )}
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
