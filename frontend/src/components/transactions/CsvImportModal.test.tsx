import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CategoryItem, CsvImportPreviewResponse } from "../../types/transaction";
import { CsvImportModal } from "./CsvImportModal";

const categories: CategoryItem[] = [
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
  {
    id: 3,
    user_id: null,
    name: "Gifts",
    type: "income",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
];

const samplePreview: CsvImportPreviewResponse = {
  filename: "revolut-nov.csv",
  source_format: "revolut",
  currency: "RON",
  total_rows_read: 6,
  valid_count: 1,
  duplicate_count: 1,
  error_count: 1,
  skipped_non_ron_count: 2,
  skipped_non_completed_count: 1,
  rows: [
    {
      row_number: 2,
      revolut_type: "Card Payment",
      transaction_date: "2026-11-08",
      type: "expense",
      amount: "25.72",
      fee: "0.08",
      currency: "RON",
      description: "Lidl",
      suggested_category_id: 1,
      suggested_category_name: "Groceries",
      external_reference_id: "rev:row2",
      is_duplicate: false,
      duplicate_reason: null,
      errors: [],
    },
    {
      row_number: 3,
      revolut_type: "Card Payment",
      transaction_date: "2026-11-07",
      type: "expense",
      amount: "15.98",
      fee: "0.00",
      currency: "RON",
      description: "Mega Image",
      suggested_category_id: 1,
      suggested_category_name: "Groceries",
      external_reference_id: "rev:row3",
      is_duplicate: true,
      duplicate_reason: "existing_import",
      errors: [],
    },
    {
      row_number: 4,
      revolut_type: "Card Payment",
      transaction_date: "2026-11-06",
      type: null,
      amount: null,
      fee: "0.00",
      currency: "RON",
      description: "Zero Test",
      suggested_category_id: null,
      suggested_category_name: null,
      external_reference_id: null,
      is_duplicate: false,
      duplicate_reason: null,
      errors: ["Amount must be non-zero."],
    },
  ],
};

describe("CsvImportModal", () => {
  it("renders summary, pre-selects ready rows, unchecks duplicates, and disables error rows", () => {
    render(
      <CsvImportModal
        preview={samplePreview}
        categories={categories}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(screen.getByText("Review CSV Import")).toBeInTheDocument();
    expect(screen.getByText("Skipped 2 non-RON rows and 1 non-completed row.")).toBeInTheDocument();
    expect(screen.getByText("Already imported")).toBeInTheDocument();
    expect(screen.getByText("Amount must be non-zero.")).toBeInTheDocument();
    expect(screen.getByText("incl. 0.08 RON fee")).toBeInTheDocument();

    const row2Checkbox = screen.getByLabelText("Select row 2") as HTMLInputElement;
    const row3Checkbox = screen.getByLabelText("Select row 3") as HTMLInputElement;
    const row4Checkbox = screen.getByLabelText("Select row 4") as HTMLInputElement;

    expect(row2Checkbox.checked).toBe(true);
    expect(row3Checkbox.checked).toBe(false);
    expect(row4Checkbox.disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Import 1 Transaction" })).toBeEnabled();
  });

  it("submits edited category, description, and opted-in duplicate with allow_duplicate=true", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <CsvImportModal
        preview={samplePreview}
        categories={categories}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.change(screen.getByLabelText("Category for row 2"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Description for row 2"), {
      target: { value: "  Lidl groceries  " },
    });
    fireEvent.click(screen.getByLabelText("Select row 3"));

    fireEvent.click(screen.getByRole("button", { name: "Import 2 Transactions" }));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith({
        rows: [
          {
            category_id: 2,
            amount: "25.72",
            transaction_date: "2026-11-08",
            description: "Lidl groceries",
            external_reference_id: "rev:row2",
            allow_duplicate: false,
          },
          {
            category_id: 1,
            amount: "15.98",
            transaction_date: "2026-11-07",
            description: "Mega Image",
            external_reference_id: "rev:row3",
            allow_duplicate: true,
          },
        ],
      });
    });
  });

  it("filters rows by status tab and displays confirm errors", async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error("Category is inactive."));
    render(
      <CsvImportModal
        preview={samplePreview}
        categories={categories}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Duplicates (1)" }));
    expect(screen.getByDisplayValue("Mega Image")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Lidl")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Import 1 Transaction" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Category is inactive.");
  });
});
