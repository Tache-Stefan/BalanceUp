import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CategoryItem, TransactionItem } from "../../types/transaction";
import { TransactionModal } from "./TransactionModal";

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
    name: "Transportation",
    type: "expense",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
  {
    id: 3,
    user_id: null,
    name: "Salary",
    type: "income",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
  {
    id: 4,
    user_id: null,
    name: "Scholarship",
    type: "income",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
];

const existingTransaction: TransactionItem = {
  id: 42,
  user_id: 1,
  category_id: 3,
  category: { id: 3, name: "Salary", type: "income" },
  amount: "2500.00",
  transaction_date: "2026-11-06",
  description: "Part-time salary - November",
  imported_from_csv: false,
  external_reference_id: null,
  created_at: "2026-11-06T09:00:00Z",
  updated_at: "2026-11-06T09:00:00Z",
};

describe("TransactionModal", () => {
  it("validates required amount and submits normalized expense payload", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <TransactionModal
        isOpen={true}
        categories={sampleCategories}
        editingTransaction={null}
        onClose={onClose}
        onSave={onSave}
      />,
    );

    const amountInput = screen.getByLabelText("Amount (RON)");
    expect(document.activeElement).toBe(amountInput);

    // Submit empty amount -> client-side validation error
    fireEvent.click(screen.getByRole("button", { name: "Save Transaction" }));
    expect(screen.getByText("Amount is required.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    // Non-positive amount
    fireEvent.change(amountInput, { target: { value: "-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Transaction" }));
    expect(screen.getByText("Amount must be greater than 0.")).toBeInTheDocument();

    // Valid values
    fireEvent.change(amountInput, { target: { value: "80" } });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-11-08" } });
    fireEvent.change(screen.getByLabelText(/Description \/ Note/i), {
      target: { value: "  Metro pass - Metrorex  " },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save Transaction" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        category_id: 2,
        amount: "80.00",
        transaction_date: "2026-11-08",
        description: "Metro pass - Metrorex",
      });
    });
  });

  it("switches category options when toggling between Expense and Income", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <TransactionModal
        isOpen={true}
        categories={sampleCategories}
        editingTransaction={null}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    const categorySelect = screen.getByLabelText("Category") as HTMLSelectElement;
    expect(categorySelect.options).toHaveLength(2);
    expect(categorySelect.options[0].text).toBe("Groceries");

    fireEvent.click(screen.getByRole("button", { name: "Income" }));

    expect(categorySelect.options).toHaveLength(2);
    expect(categorySelect.options[0].text).toBe("Salary");
    expect(categorySelect.value).toBe("3");
  });

  it("pre-populates fields in edit mode and surfaces server errors", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("Selected category is inactive."));

    render(
      <TransactionModal
        isOpen={true}
        categories={sampleCategories}
        editingTransaction={existingTransaction}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    expect(screen.getByRole("heading", { name: "Edit Transaction" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Income" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Amount (RON)")).toHaveValue(2500);
    expect(screen.getByLabelText("Date")).toHaveValue("2026-11-06");
    expect(screen.getByLabelText(/Description \/ Note/i)).toHaveValue(
      "Part-time salary - November",
    );

    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Selected category is inactive.");
  });
});
