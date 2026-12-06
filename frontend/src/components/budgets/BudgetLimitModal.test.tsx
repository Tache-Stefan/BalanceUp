import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { BudgetItem, CategoryItem } from "../../types/budget";
import { BudgetLimitModal } from "./BudgetLimitModal";

const sampleCategories: CategoryItem[] = [
  {
    id: 1,
    user_id: null,
    name: "Groceries",
    type: "expense",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
  {
    id: 2,
    user_id: null,
    name: "Entertainment",
    type: "expense",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
];

const sampleBudget: BudgetItem = {
  id: 10,
  user_id: 1,
  category_id: 2,
  category_name: "Entertainment",
  category_type: "expense",
  month: "2026-11-01",
  limit_amount: "300.00",
  spent_amount: "120.00",
  remaining_amount: "180.00",
  percentage_used: 40,
  alert_level: "under_80",
  created_at: "2026-11-01T00:00:00Z",
};

describe("BudgetLimitModal", () => {
  it("renders without a Month input field and validates limit amount > 0", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <BudgetLimitModal
        isOpen
        month="2026-11"
        categories={sampleCategories}
        editingBudget={null}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    expect(screen.queryByLabelText("Month")).not.toBeInTheDocument();
    expect(screen.getByText(/Monthly budget · November 2026/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save Budget" }));
    expect(screen.getByText("Monthly limit is required.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Monthly Limit (RON)"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Budget" }));
    expect(screen.getByText("Monthly limit must be greater than 0.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Monthly Limit (RON)"), { target: { value: "450" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Budget" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        category_id: 2,
        month: "2026-11",
        limit_amount: "450.00",
        alert_threshold_pct: 80,
      });
    });
  });

  it("offers 10% step options from 10% to 100% and submits a custom alert threshold", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <BudgetLimitModal
        isOpen
        month="2026-11"
        categories={sampleCategories}
        editingBudget={null}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    const thresholdSelect = screen.getByLabelText("Alert Threshold (%)") as HTMLSelectElement;
    expect(thresholdSelect).toHaveValue("80");
    expect(Array.from(thresholdSelect.options).map((opt) => opt.value)).toEqual([
      "10",
      "20",
      "30",
      "40",
      "50",
      "60",
      "70",
      "80",
      "90",
      "100",
    ]);

    fireEvent.change(screen.getByLabelText("Monthly Limit (RON)"), { target: { value: "500" } });
    fireEvent.change(thresholdSelect, { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Budget" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        category_id: 1,
        month: "2026-11",
        limit_amount: "500.00",
        alert_threshold_pct: 70,
      });
    });
  });

  it("supports editing and deleting an existing budget limit", async () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);

    render(
      <BudgetLimitModal
        isOpen
        month="2026-11"
        categories={sampleCategories}
        editingBudget={sampleBudget}
        onClose={vi.fn()}
        onSave={vi.fn().mockResolvedValue(undefined)}
        onDelete={onDelete}
      />,
    );

    expect(screen.getByLabelText("Category")).toBeDisabled();
    expect(screen.getByLabelText("Monthly Limit (RON)")).toHaveValue(300);

    fireEvent.click(screen.getByRole("button", { name: "Delete Limit" }));

    await waitFor(() => {
      expect(onDelete).toHaveBeenCalledWith(10);
    });
  });

  it("displays server errors when saving fails", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("Category is inactive."));

    render(
      <BudgetLimitModal
        isOpen
        month="2026-11"
        categories={sampleCategories}
        editingBudget={null}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    fireEvent.change(screen.getByLabelText("Monthly Limit (RON)"), { target: { value: "200" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Budget" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Category is inactive.");
  });
});
