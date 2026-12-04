import { useEffect, useMemo, useState } from "react";

import type {
  CategoryItem,
  CsvDuplicateReason,
  CsvImportConfirmRequest,
  CsvImportConfirmRow,
  CsvImportPreviewResponse,
  CsvImportPreviewRow,
} from "../../types/transaction";
import { formatSignedAmountRon, formatTransactionDate } from "../../utils/transaction";
import "./CsvImportModal.css";

const PREVIEW_PAGE_SIZE = 25;
const MAX_CONFIRM_ROWS = 2000;

type PreviewFilterTab = "all" | "valid" | "duplicate" | "error";

interface DraftRowState {
  selected: boolean;
  categoryId: number | null;
  description: string;
}

export interface CsvImportModalProps {
  preview: CsvImportPreviewResponse;
  categories: CategoryItem[];
  onClose: () => void;
  onConfirm: (payload: CsvImportConfirmRequest) => Promise<void>;
}

function isRowSelectable(row: CsvImportPreviewRow): boolean {
  return (
    row.errors.length === 0 &&
    row.transaction_date !== null &&
    row.amount !== null &&
    row.type !== null
  );
}

function getDuplicateReasonLabel(reason: CsvDuplicateReason | null): string {
  switch (reason) {
    case "existing_import":
      return "Already imported";
    case "existing_transaction":
      return "Matches existing transaction";
    case "duplicate_in_file":
      return "Duplicate in file";
    default:
      return "Duplicate";
  }
}

function buildInitialDrafts(
  rows: CsvImportPreviewRow[],
  categories: CategoryItem[],
): Record<number, DraftRowState> {
  const activeExpenseCategories = categories.filter((c) => c.is_active && c.type === "expense");
  const activeIncomeCategories = categories.filter((c) => c.is_active && c.type === "income");
  const activeIds = new Set(categories.filter((c) => c.is_active).map((c) => c.id));

  const drafts: Record<number, DraftRowState> = {};

  for (const row of rows) {
    const selectable = isRowSelectable(row);
    const matchingCategories =
      row.type === "income" ? activeIncomeCategories : activeExpenseCategories;

    let categoryId: number | null = null;
    if (row.suggested_category_id !== null && activeIds.has(row.suggested_category_id)) {
      categoryId = row.suggested_category_id;
    } else if (matchingCategories.length > 0) {
      categoryId = matchingCategories[0].id;
    }

    drafts[row.row_number] = {
      selected: selectable && !row.is_duplicate,
      categoryId,
      description: row.description ?? "",
    };
  }

  return drafts;
}

export function CsvImportModal({ preview, categories, onClose, onConfirm }: CsvImportModalProps) {
  const [drafts, setDrafts] = useState<Record<number, DraftRowState>>(() =>
    buildInitialDrafts(preview.rows, categories),
  );
  const [activeFilter, setActiveFilter] = useState<PreviewFilterTab>("all");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSubmitting, onClose]);

  const activeExpenseCategories = useMemo(
    () => categories.filter((c) => c.is_active && c.type === "expense"),
    [categories],
  );
  const activeIncomeCategories = useMemo(
    () => categories.filter((c) => c.is_active && c.type === "income"),
    [categories],
  );

  const filteredRows = useMemo(() => {
    return preview.rows.filter((row) => {
      if (activeFilter === "valid") {
        return isRowSelectable(row) && !row.is_duplicate;
      }
      if (activeFilter === "duplicate") {
        return row.errors.length === 0 && row.is_duplicate;
      }
      if (activeFilter === "error") {
        return row.errors.length > 0;
      }
      return true;
    });
  }, [preview.rows, activeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PREVIEW_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * PREVIEW_PAGE_SIZE;
  const pagedRows = filteredRows.slice(startIndex, startIndex + PREVIEW_PAGE_SIZE);

  const selectedRows = useMemo(() => {
    return preview.rows.filter((row) => isRowSelectable(row) && drafts[row.row_number]?.selected);
  }, [preview.rows, drafts]);

  const selectedCount = selectedRows.length;
  const selectableCount = useMemo(
    () => preview.rows.filter((row) => isRowSelectable(row)).length,
    [preview.rows],
  );

  const updateRowDraft = (rowNumber: number, patch: Partial<DraftRowState>) => {
    setDrafts((prev) => ({
      ...prev,
      [rowNumber]: {
        ...prev[rowNumber],
        ...patch,
      },
    }));
  };

  const handleSelectAllValid = () => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const row of preview.rows) {
        if (next[row.row_number]) {
          next[row.row_number] = {
            ...next[row.row_number],
            selected: isRowSelectable(row) && !row.is_duplicate,
          };
        }
      }
      return next;
    });
  };

  const handleDeselectAll = () => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const row of preview.rows) {
        if (next[row.row_number]) {
          next[row.row_number] = {
            ...next[row.row_number],
            selected: false,
          };
        }
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (isSubmitting || selectedCount === 0) {
      return;
    }

    if (selectedCount > MAX_CONFIRM_ROWS) {
      setSubmitError(`You can import at most ${MAX_CONFIRM_ROWS} transactions per batch.`);
      return;
    }

    const confirmRows: CsvImportConfirmRow[] = [];
    for (const row of selectedRows) {
      const draft = drafts[row.row_number];
      if (!draft || draft.categoryId === null) {
        setSubmitError(
          `Row #${row.row_number} is missing a category. Please assign a category or uncheck it.`,
        );
        return;
      }
      if (!row.amount || !row.transaction_date) {
        setSubmitError(`Row #${row.row_number} is missing required date or amount values.`);
        return;
      }

      const trimmedDescription = draft.description.trim();
      confirmRows.push({
        category_id: draft.categoryId,
        amount: row.amount,
        transaction_date: row.transaction_date,
        description: trimmedDescription ? trimmedDescription.slice(0, 255) : null,
        external_reference_id: row.external_reference_id,
        allow_duplicate: row.is_duplicate,
      });
    }

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await onConfirm({ rows: confirmRows });
    } catch (error: unknown) {
      setSubmitError(
        error instanceof Error ? error.message : "Failed to import transactions. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const skippedParts: string[] = [];
  if (preview.skipped_non_ron_count > 0) {
    skippedParts.push(
      `${preview.skipped_non_ron_count} non-RON ${
        preview.skipped_non_ron_count === 1 ? "row" : "rows"
      }`,
    );
  }
  if (preview.skipped_non_completed_count > 0) {
    skippedParts.push(
      `${preview.skipped_non_completed_count} non-completed ${
        preview.skipped_non_completed_count === 1 ? "row" : "rows"
      }`,
    );
  }

  return (
    <div
      className="tx-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="tx-modal csv-modal">
        <div className="tx-modal__header csv-modal__header">
          <div>
            <h2 id="csv-import-modal-title" className="tx-modal__title">
              Review CSV Import
            </h2>
            <p className="tx-modal__subtitle">
              {preview.filename} &middot; Revolut ({preview.currency}) &middot;{" "}
              {preview.total_rows_read} {preview.total_rows_read === 1 ? "row" : "rows"} read
            </p>
          </div>
          <button
            type="button"
            className="tx-modal__close"
            aria-label="Close CSV import preview"
            disabled={isSubmitting}
            onClick={onClose}
          >
            &times;
          </button>
        </div>

        <div className="csv-modal__summary">
          <div className="csv-summary-pills">
            <span className="csv-summary-pill csv-summary-pill--valid">
              {preview.valid_count} Ready
            </span>
            <span className="csv-summary-pill csv-summary-pill--duplicate">
              {preview.duplicate_count} {preview.duplicate_count === 1 ? "Duplicate" : "Duplicates"}
            </span>
            <span className="csv-summary-pill csv-summary-pill--error">
              {preview.error_count} {preview.error_count === 1 ? "Error" : "Errors"}
            </span>
          </div>
          {skippedParts.length > 0 && (
            <p className="csv-modal__skipped-note">Skipped {skippedParts.join(" and ")}.</p>
          )}
        </div>

        {preview.rows.length === 0 ? (
          <div className="csv-modal__empty">
            <p className="csv-modal__empty-title">No importable RON transactions found</p>
            <p className="csv-modal__empty-copy">
              Only completed RON transactions from Revolut CSV exports can be imported.
            </p>
          </div>
        ) : (
          <>
            <div className="csv-modal__toolbar">
              <div className="csv-filter-tabs" role="tablist" aria-label="Filter preview rows">
                {(
                  [
                    { id: "all", label: `All (${preview.rows.length})` },
                    { id: "valid", label: `Ready (${preview.valid_count})` },
                    { id: "duplicate", label: `Duplicates (${preview.duplicate_count})` },
                    { id: "error", label: `Errors (${preview.error_count})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeFilter === tab.id}
                    className={`csv-filter-tab${
                      activeFilter === tab.id ? " csv-filter-tab--active" : ""
                    }`}
                    onClick={() => {
                      setActiveFilter(tab.id);
                      setCurrentPage(1);
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="csv-bulk-actions">
                <span className="csv-bulk-actions__count">
                  {selectedCount} of {selectableCount} selected
                </span>
                <button
                  type="button"
                  className="csv-link-btn"
                  disabled={isSubmitting}
                  onClick={handleSelectAllValid}
                >
                  Select all ready
                </button>
                <button
                  type="button"
                  className="csv-link-btn"
                  disabled={isSubmitting || selectedCount === 0}
                  onClick={handleDeselectAll}
                >
                  Deselect all
                </button>
              </div>
            </div>

            <div className="csv-modal__table-wrap">
              {pagedRows.length === 0 ? (
                <div className="csv-modal__empty csv-modal__empty--compact">
                  No rows match this filter.
                </div>
              ) : (
                <table className="csv-preview-table">
                  <thead>
                    <tr>
                      <th scope="col" className="csv-preview-table__col-check">
                        Import
                      </th>
                      <th scope="col">Status</th>
                      <th scope="col">Date</th>
                      <th scope="col">Description</th>
                      <th scope="col">Category</th>
                      <th scope="col" className="csv-preview-table__col-right">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedRows.map((row) => {
                      const selectable = isRowSelectable(row);
                      const draft = drafts[row.row_number];
                      const rowCategories =
                        row.type === "income" ? activeIncomeCategories : activeExpenseCategories;
                      const feeNumber = Number.parseFloat(row.fee);
                      const hasFee = Number.isFinite(feeNumber) && feeNumber > 0;
                      const isIncome = row.type === "income";

                      return (
                        <tr
                          key={row.row_number}
                          className={
                            !selectable
                              ? "csv-preview-row--error"
                              : row.is_duplicate
                                ? "csv-preview-row--duplicate"
                                : ""
                          }
                        >
                          <td className="csv-preview-table__col-check">
                            <input
                              type="checkbox"
                              checked={Boolean(draft?.selected)}
                              disabled={!selectable || isSubmitting}
                              aria-label={`Select row ${row.row_number}`}
                              onChange={(event) =>
                                updateRowDraft(row.row_number, { selected: event.target.checked })
                              }
                            />
                          </td>
                          <td>
                            {row.errors.length > 0 ? (
                              <div className="csv-status-cell">
                                <span className="csv-status-pill csv-status-pill--error">
                                  Error
                                </span>
                                <span className="csv-status-detail">{row.errors.join(" ")}</span>
                              </div>
                            ) : row.is_duplicate ? (
                              <div className="csv-status-cell">
                                <span className="csv-status-pill csv-status-pill--duplicate">
                                  Duplicate
                                </span>
                                <span className="csv-status-detail">
                                  {getDuplicateReasonLabel(row.duplicate_reason)}
                                </span>
                              </div>
                            ) : (
                              <span className="csv-status-pill csv-status-pill--ready">Ready</span>
                            )}
                          </td>
                          <td className="csv-preview-table__date">
                            {row.transaction_date
                              ? formatTransactionDate(row.transaction_date)
                              : "—"}
                          </td>
                          <td>
                            <input
                              type="text"
                              className="csv-preview-input"
                              maxLength={255}
                              value={draft?.description ?? ""}
                              disabled={!selectable || isSubmitting}
                              aria-label={`Description for row ${row.row_number}`}
                              onChange={(event) =>
                                updateRowDraft(row.row_number, { description: event.target.value })
                              }
                            />
                          </td>
                          <td>
                            {selectable ? (
                              <select
                                className="csv-preview-select"
                                value={draft?.categoryId !== null ? String(draft.categoryId) : ""}
                                disabled={isSubmitting}
                                aria-label={`Category for row ${row.row_number}`}
                                onChange={(event) =>
                                  updateRowDraft(row.row_number, {
                                    categoryId: event.target.value
                                      ? Number(event.target.value)
                                      : null,
                                  })
                                }
                              >
                                {rowCategories.length === 0 && (
                                  <option value="">No categories available</option>
                                )}
                                {rowCategories.map((cat) => (
                                  <option key={cat.id} value={String(cat.id)}>
                                    {cat.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="csv-preview-table__muted">—</span>
                            )}
                          </td>
                          <td className="csv-preview-table__col-right">
                            {row.amount && row.type ? (
                              <div className="csv-amount-cell">
                                <span
                                  className={`csv-amount-value${
                                    isIncome ? " csv-amount-value--income" : ""
                                  }`}
                                >
                                  {formatSignedAmountRon(row.amount, row.type)}
                                </span>
                                {hasFee && (
                                  <span className="csv-amount-fee">
                                    incl. {feeNumber.toFixed(2)} RON fee
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="csv-preview-table__muted">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {totalPages > 1 && (
              <div className="csv-modal__pagination">
                <span className="csv-modal__pagination-info">
                  Page {safePage} of {totalPages} ({filteredRows.length} rows)
                </span>
                <div className="csv-modal__pagination-btns">
                  <button
                    type="button"
                    className="tx-page-btn"
                    disabled={safePage <= 1 || isSubmitting}
                    onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                  >
                    &lsaquo; Previous
                  </button>
                  <button
                    type="button"
                    className="tx-page-btn"
                    disabled={safePage >= totalPages || isSubmitting}
                    onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                  >
                    Next &rsaquo;
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {submitError && (
          <div className="tx-modal__alert csv-modal__alert" role="alert">
            {submitError}
          </div>
        )}

        <div className="tx-modal__footer csv-modal__footer">
          <button
            type="button"
            className="tx-btn tx-btn--secondary"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="tx-btn tx-btn--primary"
            disabled={isSubmitting || selectedCount === 0 || selectedCount > MAX_CONFIRM_ROWS}
            onClick={handleSubmit}
          >
            {isSubmitting
              ? "Importing..."
              : `Import ${selectedCount} ${selectedCount === 1 ? "Transaction" : "Transactions"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
