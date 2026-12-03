import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DashboardSavingsGoalsSummary, SavingsGoalItem } from "../../types/dashboard";
import { SavingsGoalModal } from "./SavingsGoalModal";
import { SavingsGoalsCard } from "./SavingsGoalsCard";

const ACTIVE_GOAL: SavingsGoalItem = {
  id: 1,
  user_id: 1,
  name: "Emergency Fund",
  target_amount: "1000.00",
  saved_amount: "400.00",
  remaining_amount: "600.00",
  progress_percentage: 40.0,
  deadline: "2027-06-01",
  status: "active",
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-01T10:00:00Z",
};

const ACHIEVED_GOAL: SavingsGoalItem = {
  id: 2,
  user_id: 1,
  name: "Headphones",
  target_amount: "500.00",
  saved_amount: "500.00",
  remaining_amount: "0.00",
  progress_percentage: 100.0,
  deadline: null,
  status: "achieved",
  created_at: "2026-10-01T10:00:00Z",
  updated_at: "2026-11-02T10:00:00Z",
};

const SAMPLE_SUMMARY: DashboardSavingsGoalsSummary = {
  active_count: 1,
  achieved_count: 1,
  total_saved: "900.00",
  total_target: "1500.00",
  overall_progress_pct: 60.0,
  goals: [ACTIVE_GOAL, ACHIEVED_GOAL],
};

describe("SavingsGoalsCard & SavingsGoalModal", () => {
  it("renders goals, achieved badge, and submits an inline contribution", async () => {
    const onContribute = vi.fn().mockResolvedValue(undefined);
    const onEdit = vi.fn();
    const onDelete = vi.fn().mockResolvedValue(undefined);
    const onAdd = vi.fn();

    render(
      <SavingsGoalsCard
        savingsGoals={SAMPLE_SUMMARY}
        onAddGoal={onAdd}
        onEditGoal={onEdit}
        onContributeGoal={onContribute}
        onDeleteGoal={onDelete}
      />,
    );

    expect(screen.getByText("1 active · 1 achieved")).toBeInTheDocument();
    expect(screen.getByText("Emergency Fund")).toBeInTheDocument();
    expect(screen.getByText("Achieved")).toBeInTheDocument();

    const addFundsButtons = screen.getAllByRole("button", { name: "+ Add Funds" });
    fireEvent.click(addFundsButtons[0]);

    const input = screen.getByLabelText("Contribution amount for Emergency Fund");
    fireEvent.change(input, { target: { value: "250" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => {
      expect(onContribute).toHaveBeenCalledWith(1, "250.00");
    });
  });

  it("validates and submits a new savings goal in SavingsGoalModal", async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <SavingsGoalModal
        isOpen
        editingGoal={null}
        onClose={onClose}
        onCreate={onCreate}
        onUpdate={onUpdate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Create Goal" }));
    expect(screen.getByText("Goal name is required.")).toBeInTheDocument();
    expect(screen.getByText("Target amount is required.")).toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Goal Name"), { target: { value: "Laptop Upgrade" } });
    fireEvent.change(screen.getByLabelText("Target Amount (RON)"), { target: { value: "3500" } });
    fireEvent.change(screen.getByLabelText("Saved So Far (RON)"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Goal" }));

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith({
        name: "Laptop Upgrade",
        target_amount: "3500.00",
        saved_amount: "500.00",
        deadline: null,
      });
    });
  });
});
