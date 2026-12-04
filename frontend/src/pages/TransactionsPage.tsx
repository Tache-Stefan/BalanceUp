import { type ChangeEvent, type DragEvent, useEffect, useMemo, useRef, useState } from "react";

import { AppLayout } from "../components/layout/AppLayout";
import { CsvImportModal } from "../components/transactions/CsvImportModal";
import { TransactionModal } from "../components/transactions/TransactionModal";
import { useAuth } from "../hooks/useAuth";
import {
  confirmCsvImport,
  createTransaction,
  deleteTransaction,
  getCategories,
  listTransactions,
  previewCsvImport,
  updateTransaction,
} from "../services/transactionService";
import type {
  CategoryItem,
  CategoryType,
  CreateTransactionPayload,
  CsvImportConfirmRequest,
  CsvImportPreviewResponse,
  DateRangePreset,
  TransactionItem,
  TransactionSortOption,
} from "../types/transaction";
import {
  formatSignedAmountRon,
  formatTransactionDate,
  getCategoryPillTone,
  getCurrentMonthValue,
  getDateRangeBounds,
  getDateRangeOptionLabels,
  isNumericSearchQuery,
  matchesTransactionSearch,
  sortTransactions,
} from "../utils/transaction";
import "./TransactionsPage.css";

const PAGE_SIZE = 10;
const MAX_CSV_FILE_SIZE_BYTES = 5 * 1024 * 1024;

function ImportCsvIcon() {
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
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  );
}

function UploadCloudIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function SearchIcon() {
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
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function CalendarIcon() {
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
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function PencilIcon() {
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
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

function TrashIcon() {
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
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

function ChevronIcon({ expanded }: { expanded: boolean }) {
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
      style={{ transform: expanded ? "rotate(0deg)" : "rotate(180deg)", transition: "0.15s ease" }}
    >
      <polyline points="18 15 12 9 6 15" />
    </svg>
  );
}

export function TransactionsPage() {
  const { refreshUser } = useAuth();

  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [loadedQueryKey, setLoadedQueryKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<"all" | CategoryType>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRangePreset>("this_month");
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthValue());
  const [sortBy, setSortBy] = useState<TransactionSortOption>("newest");
  const [currentPage, setCurrentPage] = useState<number>(1);

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingTransaction, setEditingTransaction] = useState<TransactionItem | null>(null);
  const [deletingTransaction, setDeletingTransaction] = useState<TransactionItem | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [isCsvBannerExpanded, setIsCsvBannerExpanded] = useState<boolean>(true);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [isCsvPreviewLoading, setIsCsvPreviewLoading] = useState<boolean>(false);
  const [csvPreview, setCsvPreview] = useState<CsvImportPreviewResponse | null>(null);
  const [csvNotice, setCsvNotice] = useState<string | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const dateRangeLabels = useMemo(() => getDateRangeOptionLabels(), []);
  const { startDate, endDate } = useMemo(
    () => getDateRangeBounds(dateRange, undefined, selectedMonth),
    [dateRange, selectedMonth],
  );

  const filterCategories = useMemo(() => {
    if (typeFilter === "all") {
      return categories;
    }
    return categories.filter((category) => category.type === typeFilter);
  }, [categories, typeFilter]);

  useEffect(() => {
    let active = true;

    getCategories()
      .then((res) => {
        if (active) {
          setCategories(res);
        }
      })
      .catch(() => {
        // Categories load failure will surface when opening the modal or loading transactions.
      });

    return () => {
      active = false;
    };
  }, []);

  const backendSearch =
    searchQuery.trim() && !isNumericSearchQuery(searchQuery) ? searchQuery.trim() : undefined;

  const queryKey = `${typeFilter}|${categoryFilter}|${startDate ?? ""}|${endDate ?? ""}|${backendSearch ?? ""}|${reloadToken}`;
  const isLoading = loadedQueryKey !== queryKey;

  useEffect(() => {
    let active = true;

    listTransactions({
      type: typeFilter === "all" ? undefined : typeFilter,
      category_id: categoryFilter === "all" ? undefined : Number(categoryFilter),
      start_date: startDate,
      end_date: endDate,
      search: backendSearch,
      limit: 500,
    })
      .then((items) => {
        if (!active) {
          return;
        }
        setTransactions(items);
        setErrorMessage(null);
        setLoadedQueryKey(queryKey);
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setErrorMessage(error instanceof Error ? error.message : "Failed to load transactions.");
        setLoadedQueryKey(queryKey);
      });

    return () => {
      active = false;
    };
  }, [typeFilter, categoryFilter, startDate, endDate, backendSearch, queryKey]);

  const visibleTransactions = useMemo(() => {
    const searched = transactions.filter((item) => matchesTransactionSearch(item, searchQuery));
    return sortTransactions(searched, sortBy);
  }, [transactions, searchQuery, sortBy]);

  const totalCount = visibleTransactions.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const pagedTransactions = visibleTransactions.slice(startIndex, startIndex + PAGE_SIZE);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    typeFilter !== "all" ||
    categoryFilter !== "all" ||
    dateRange !== "this_month";

  const triggerReload = () => {
    setReloadToken((prev) => prev + 1);
  };

  const handleTypeFilterChange = (nextType: "all" | CategoryType) => {
    setTypeFilter(nextType);
    if (nextType !== "all" && categoryFilter !== "all") {
      const selected = categories.find((cat) => String(cat.id) === categoryFilter);
      if (selected && selected.type !== nextType) {
        setCategoryFilter("all");
      }
    }
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setTypeFilter("all");
    setCategoryFilter("all");
    setDateRange("all_time");
    setSortBy("newest");
    setCurrentPage(1);
  };

  const openCreateModal = () => {
    setEditingTransaction(null);
    setIsModalOpen(true);
  };

  const openEditModal = (transaction: TransactionItem) => {
    setEditingTransaction(transaction);
    setIsModalOpen(true);
  };

  const handleSaveTransaction = async (payload: CreateTransactionPayload) => {
    if (editingTransaction) {
      await updateTransaction(editingTransaction.id, payload);
    } else {
      await createTransaction(payload);
    }
    setIsModalOpen(false);
    setEditingTransaction(null);
    triggerReload();
    void refreshUser();
  };

  const handleConfirmDelete = async () => {
    if (!deletingTransaction || isDeleting) {
      return;
    }

    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteTransaction(deletingTransaction.id);
      setDeletingTransaction(null);
      triggerReload();
    } catch (error: unknown) {
      setDeleteError(
        error instanceof Error ? error.message : "Failed to delete transaction. Please try again.",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCsvFileSelected = async (file: File | null | undefined) => {
    if (!file || isCsvPreviewLoading) {
      return;
    }
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setCsvNotice(null);
      setCsvError("Please select a valid .csv bank statement file.");
      return;
    }
    if (file.size > MAX_CSV_FILE_SIZE_BYTES) {
      setCsvNotice(null);
      setCsvError("CSV file exceeds the maximum allowed size of 5 MB.");
      return;
    }

    setCsvError(null);
    setCsvNotice(`Parsing "${file.name}"...`);
    setIsCsvPreviewLoading(true);
    try {
      const [preview] = await Promise.all([
        previewCsvImport(file),
        categories.length === 0
          ? getCategories()
              .then((res) => setCategories(res))
              .catch(() => {})
          : Promise.resolve(),
      ]);
      setCsvPreview(preview);
      setCsvNotice(null);
    } catch (error: unknown) {
      setCsvNotice(null);
      setCsvError(
        error instanceof Error ? error.message : "Failed to parse CSV file. Please try again.",
      );
    } finally {
      setIsCsvPreviewLoading(false);
    }
  };

  const handleConfirmCsvImport = async (payload: CsvImportConfirmRequest) => {
    const filename = csvPreview?.filename ?? "CSV file";
    const result = await confirmCsvImport(payload);
    setCsvPreview(null);
    setCsvError(null);

    const skippedSuffix =
      result.skipped_duplicate_count > 0
        ? ` (${result.skipped_duplicate_count} ${
            result.skipped_duplicate_count === 1 ? "duplicate" : "duplicates"
          } skipped)`
        : "";

    if (result.imported_count > 0) {
      setCsvNotice(
        `Imported ${result.imported_count} ${
          result.imported_count === 1 ? "transaction" : "transactions"
        } from "${filename}"${skippedSuffix}.`,
      );
      triggerReload();
      void refreshUser();
    } else {
      setCsvNotice(`No new transactions imported from "${filename}"${skippedSuffix}.`);
    }
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    void handleCsvFileSelected(event.target.files?.[0]);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    void handleCsvFileSelected(event.dataTransfer.files?.[0]);
  };

  const headerActions = (
    <>
      <button
        type="button"
        className="tx-header-btn tx-header-btn--secondary"
        disabled={isCsvPreviewLoading}
        onClick={() => {
          setIsCsvBannerExpanded(true);
          fileInputRef.current?.click();
        }}
      >
        <ImportCsvIcon />
        <span>{isCsvPreviewLoading ? "Parsing CSV..." : "Import CSV"}</span>
      </button>
      <button
        type="button"
        className="tx-header-btn tx-header-btn--primary"
        onClick={openCreateModal}
      >
        + Add Transaction
      </button>
    </>
  );

  const showingFrom = totalCount === 0 ? 0 : startIndex + 1;
  const showingTo = Math.min(startIndex + PAGE_SIZE, totalCount);

  return (
    <AppLayout
      title="Transactions"
      subtitle="Track, filter, and import your income and expenses."
      headerActions={headerActions}
    >
      <section
        className={`csv-dropzone${isDragOver ? " csv-dropzone--dragover" : ""}${
          !isCsvBannerExpanded ? " csv-dropzone--collapsed" : ""
        }`}
        aria-label="CSV bank statement import"
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="csv-dropzone__input"
          aria-label="Upload CSV bank statement"
          onChange={handleFileInputChange}
        />

        <div className="csv-dropzone__main">
          <span className="csv-dropzone__icon" aria-hidden="true">
            <UploadCloudIcon />
          </span>
          <div className="csv-dropzone__copy">
            <p className="csv-dropzone__title">
              Drag &amp; drop your bank statement (.csv) here, or{" "}
              <button
                type="button"
                className="csv-dropzone__browse"
                disabled={isCsvPreviewLoading}
                onClick={() => fileInputRef.current?.click()}
              >
                browse files
              </button>
            </p>
            {isCsvBannerExpanded && (
              <p className="csv-dropzone__subtitle">
                Supported format: Revolut bank statement CSV exports (RON). Duplicate transactions
                are automatically detected.
              </p>
            )}
            {csvNotice && (
              <p className="csv-dropzone__notice" role="status">
                {csvNotice}
              </p>
            )}
            {csvError && (
              <p className="csv-dropzone__error" role="alert">
                {csvError}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          className="csv-dropzone__toggle"
          aria-label={isCsvBannerExpanded ? "Collapse CSV import area" : "Expand CSV import area"}
          aria-expanded={isCsvBannerExpanded}
          onClick={() => setIsCsvBannerExpanded((prev) => !prev)}
        >
          <ChevronIcon expanded={isCsvBannerExpanded} />
        </button>
      </section>

      <section
        className={`tx-filters${dateRange === "specific_month" ? " tx-filters--with-month" : ""}`}
        aria-label="Filter transactions"
      >
        <div className="tx-filter-group tx-filter-group--search">
          <label htmlFor="tx-filter-search">Search transactions</label>
          <div className="tx-input-icon-wrap">
            <span className="tx-input-icon">
              <SearchIcon />
            </span>
            <input
              id="tx-filter-search"
              type="search"
              placeholder="Search by note, merchant, or amount..."
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setCurrentPage(1);
              }}
            />
          </div>
        </div>

        <div className="tx-filter-group tx-filter-group--compact">
          <label htmlFor="tx-filter-type">Type</label>
          <select
            id="tx-filter-type"
            value={typeFilter}
            onChange={(event) => handleTypeFilterChange(event.target.value as "all" | CategoryType)}
          >
            <option value="all">All</option>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
        </div>

        <div className="tx-filter-group">
          <label htmlFor="tx-filter-category">Category</label>
          <select
            id="tx-filter-category"
            value={categoryFilter}
            onChange={(event) => {
              setCategoryFilter(event.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="all">All Categories</option>
            {filterCategories.map((category) => (
              <option key={category.id} value={String(category.id)}>
                {category.name}
              </option>
            ))}
          </select>
        </div>

        <div className="tx-filter-group tx-filter-group--date">
          <label htmlFor="tx-filter-date-range">Date range</label>
          <div className="tx-input-icon-wrap">
            <span className="tx-input-icon">
              <CalendarIcon />
            </span>
            <select
              id="tx-filter-date-range"
              className="tx-select--with-icon"
              value={dateRange}
              onChange={(event) => {
                setDateRange(event.target.value as DateRangePreset);
                setCurrentPage(1);
              }}
            >
              <option value="this_month">{dateRangeLabels.this_month}</option>
              <option value="last_month">{dateRangeLabels.last_month}</option>
              <option value="specific_month">{dateRangeLabels.specific_month}</option>
              <option value="last_30_days">{dateRangeLabels.last_30_days}</option>
              <option value="this_year">{dateRangeLabels.this_year}</option>
              <option value="all_time">{dateRangeLabels.all_time}</option>
            </select>
          </div>
        </div>

        {dateRange === "specific_month" && (
          <div className="tx-filter-group tx-filter-group--month">
            <label htmlFor="tx-filter-month">Month</label>
            <input
              id="tx-filter-month"
              type="month"
              value={selectedMonth}
              onChange={(event) => {
                if (event.target.value) {
                  setSelectedMonth(event.target.value);
                  setCurrentPage(1);
                }
              }}
            />
          </div>
        )}

        <div className="tx-filter-group">
          <label htmlFor="tx-filter-sort">Sort</label>
          <select
            id="tx-filter-sort"
            value={sortBy}
            onChange={(event) => {
              setSortBy(event.target.value as TransactionSortOption);
              setCurrentPage(1);
            }}
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="highest">Highest Amount</option>
            <option value="lowest">Lowest Amount</option>
          </select>
        </div>
      </section>

      {errorMessage && (
        <div className="tx-error-banner" role="alert">
          <span>{errorMessage}</span>
          <button type="button" className="tx-retry-btn" onClick={triggerReload}>
            Retry
          </button>
        </div>
      )}

      <section className="tx-table-card" aria-label="Transaction history">
        {isLoading ? (
          <div className="tx-state-panel" role="status">
            Loading transactions...
          </div>
        ) : pagedTransactions.length === 0 ? (
          <div className="tx-state-panel">
            <h3 className="tx-state-panel__title">
              {hasActiveFilters
                ? "No transactions match your current filters"
                : "No transactions recorded yet"}
            </h3>
            <p className="tx-state-panel__copy">
              {hasActiveFilters
                ? "Try broadening your date range or clearing the search filters."
                : "Add your first income or expense to start tracking your budget and building your daily streak."}
            </p>
            <div className="tx-state-panel__actions">
              {hasActiveFilters && (
                <button
                  type="button"
                  className="tx-header-btn tx-header-btn--secondary"
                  onClick={handleResetFilters}
                >
                  Show All Transactions
                </button>
              )}
              <button
                type="button"
                className="tx-header-btn tx-header-btn--primary"
                onClick={openCreateModal}
              >
                + Add Transaction
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="tx-table-scroll">
              <table className="tx-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Category</th>
                    <th scope="col">Description / Note</th>
                    <th scope="col">Type</th>
                    <th scope="col" className="tx-table__col-right">
                      Amount
                    </th>
                    <th scope="col" className="tx-table__col-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pagedTransactions.map((transaction) => {
                    const pillTone = getCategoryPillTone(
                      transaction.category.name,
                      transaction.category.type,
                    );
                    const isIncome = transaction.category.type === "income";
                    const rowLabel = transaction.description || transaction.category.name;

                    return (
                      <tr key={transaction.id}>
                        <td className="tx-table__date">
                          {formatTransactionDate(transaction.transaction_date)}
                        </td>
                        <td>
                          <span className={`tx-category-pill tx-category-pill--${pillTone}`}>
                            {transaction.category.name}
                          </span>
                        </td>
                        <td className="tx-table__desc">
                          {transaction.description ? (
                            transaction.description
                          ) : (
                            <span className="tx-table__desc-empty">No description</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`tx-type-pill tx-type-pill--${
                              isIncome ? "income" : "expense"
                            }`}
                          >
                            {isIncome ? "Income" : "Expense"}
                          </span>
                        </td>
                        <td
                          className={`tx-table__amount${
                            isIncome ? " tx-table__amount--income" : ""
                          }`}
                        >
                          {formatSignedAmountRon(transaction.amount, transaction.category.type)}
                        </td>
                        <td className="tx-table__actions">
                          <button
                            type="button"
                            className="tx-icon-btn"
                            aria-label={`Edit transaction ${rowLabel}`}
                            title="Edit transaction"
                            onClick={() => openEditModal(transaction)}
                          >
                            <PencilIcon />
                          </button>
                          <button
                            type="button"
                            className="tx-icon-btn tx-icon-btn--danger"
                            aria-label={`Delete transaction ${rowLabel}`}
                            title="Delete transaction"
                            onClick={() => {
                              setDeleteError(null);
                              setDeletingTransaction(transaction);
                            }}
                          >
                            <TrashIcon />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <footer className="tx-pagination">
              <p className="tx-pagination__summary">
                Showing {showingFrom}&ndash;{showingTo} of {totalCount}{" "}
                {totalCount === 1 ? "transaction" : "transactions"}
              </p>

              <div className="tx-pagination__controls">
                <button
                  type="button"
                  className="tx-page-btn"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                >
                  &lsaquo; Previous
                </button>
                <span className="tx-pagination__indicator">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  className="tx-page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                >
                  Next &rsaquo;
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {csvPreview && (
        <CsvImportModal
          key={`${csvPreview.filename}-${csvPreview.total_rows_read}`}
          preview={csvPreview}
          categories={categories}
          onClose={() => setCsvPreview(null)}
          onConfirm={handleConfirmCsvImport}
        />
      )}

      {isModalOpen && (
        <TransactionModal
          key={editingTransaction ? `edit-${editingTransaction.id}` : "create-tx"}
          isOpen={isModalOpen}
          categories={categories}
          editingTransaction={editingTransaction}
          onClose={() => {
            setIsModalOpen(false);
            setEditingTransaction(null);
          }}
          onSave={handleSaveTransaction}
        />
      )}

      {deletingTransaction && (
        <div
          className="tx-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-delete-title"
          onClick={(event) => {
            if (event.target === event.currentTarget && !isDeleting) {
              setDeletingTransaction(null);
            }
          }}
        >
          <div className="tx-modal tx-confirm-modal">
            <h3 id="tx-delete-title" className="tx-modal__title">
              Delete transaction?
            </h3>
            <p className="tx-confirm-modal__copy">
              Are you sure you want to permanently remove{" "}
              <strong>
                {deletingTransaction.description || deletingTransaction.category.name}
              </strong>{" "}
              (
              {formatSignedAmountRon(deletingTransaction.amount, deletingTransaction.category.type)}
              )? This action cannot be undone.
            </p>
            {deleteError && (
              <div className="tx-modal__alert" role="alert">
                {deleteError}
              </div>
            )}
            <div className="tx-modal__footer">
              <button
                type="button"
                className="tx-btn tx-btn--secondary"
                disabled={isDeleting}
                onClick={() => setDeletingTransaction(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tx-btn tx-btn--danger"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
              >
                {isDeleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
