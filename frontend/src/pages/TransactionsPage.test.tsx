import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextValue } from "../context/authContext";
import type { AuthUser } from "../types/auth";
import type { CategoryItem, TransactionItem } from "../types/transaction";
import { TransactionsPage } from "./TransactionsPage";

const sampleUser: AuthUser = {
  id: 1,
  email: "maria@example.com",
  display_name: "Maria",
  role: "user",
  is_active: true,
  current_streak_days: 5,
  last_activity_date: null,
  created_at: "2026-11-26T12:00:00Z",
};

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
];

const sampleTransactions: TransactionItem[] = [
  {
    id: 101,
    user_id: 1,
    category_id: 1,
    category: { id: 1, name: "Groceries", type: "expense" },
    amount: "142.50",
    transaction_date: "2026-11-08",
    description: "Grocery shopping - Lidl",
    imported_from_csv: false,
    external_reference_id: null,
    created_at: "2026-11-08T10:00:00Z",
    updated_at: "2026-11-08T10:00:00Z",
  },
  {
    id: 102,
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
  },
  {
    id: 103,
    user_id: 1,
    category_id: 2,
    category: { id: 2, name: "Transportation", type: "expense" },
    amount: "80.00",
    transaction_date: "2026-11-05",
    description: "Metro pass - Metrorex",
    imported_from_csv: false,
    external_reference_id: null,
    created_at: "2026-11-05T08:00:00Z",
    updated_at: "2026-11-05T08:00:00Z",
  },
];

function renderTransactionsPage(refreshUser = vi.fn().mockResolvedValue(null)) {
  const authValue: AuthContextValue = {
    token: "test-jwt",
    user: sampleUser,
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser,
  };

  return {
    refreshUser,
    ...render(
      <MemoryRouter initialEntries={["/transactions"]}>
        <AuthContext.Provider value={authValue}>
          <TransactionsPage />
        </AuthContext.Provider>
      </MemoryRouter>,
    ),
  };
}

describe("TransactionsPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders empty state when there are no transactions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/api/v1/categories")) {
          return { ok: true, status: 200, text: async () => JSON.stringify(sampleCategories) };
        }
        return { ok: true, status: 200, text: async () => JSON.stringify([]) };
      }),
    );

    renderTransactionsPage();

    expect(await screen.findByText("No transactions recorded yet")).toBeInTheDocument();
  });

  it("renders transactions table, supports numeric amount search, and sorts by highest amount", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/api/v1/categories")) {
          return { ok: true, status: 200, text: async () => JSON.stringify(sampleCategories) };
        }
        return { ok: true, status: 200, text: async () => JSON.stringify(sampleTransactions) };
      }),
    );

    renderTransactionsPage();

    expect(await screen.findByText("Grocery shopping - Lidl")).toBeInTheDocument();
    expect(screen.getByText("-142.50 RON")).toBeInTheDocument();
    expect(screen.getByText("+2,500.00 RON")).toBeInTheDocument();
    expect(screen.getByText(/Showing 1.*3 of 3 transactions/)).toBeInTheDocument();

    // Sort by highest amount -> Salary (2,500.00) should be first row
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "highest" } });
    const rowsAfterSort = screen.getAllByRole("row");
    expect(rowsAfterSort[1]).toHaveTextContent("Part-time salary - November");

    // Numeric search filters client-side by amount
    fireEvent.change(screen.getByLabelText("Search transactions"), {
      target: { value: "142.50" },
    });
    expect(await screen.findByText("Grocery shopping - Lidl")).toBeInTheDocument();
    expect(screen.queryByText("Metro pass - Metrorex")).not.toBeInTheDocument();
  });

  it("creates a transaction via modal and refreshes user streak", async () => {
    let items = [...sampleTransactions];

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/api/v1/categories")) {
        return { ok: true, status: 200, text: async () => JSON.stringify(sampleCategories) };
      }
      if (init?.method === "POST" && url.endsWith("/api/v1/transactions")) {
        const body = JSON.parse(String(init.body));
        const created: TransactionItem = {
          id: 200,
          user_id: 1,
          category_id: body.category_id,
          category: { id: 1, name: "Groceries", type: "expense" },
          amount: body.amount,
          transaction_date: body.transaction_date,
          description: body.description,
          imported_from_csv: false,
          external_reference_id: null,
          created_at: "2026-11-09T10:00:00Z",
          updated_at: "2026-11-09T10:00:00Z",
        };
        items = [created, ...items];
        return { ok: true, status: 201, text: async () => JSON.stringify(created) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify(items) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { refreshUser } = renderTransactionsPage();

    expect(await screen.findByText("Grocery shopping - Lidl")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+ Add Transaction" }));
    fireEvent.change(screen.getByLabelText("Amount (RON)"), { target: { value: "24.50" } });
    fireEvent.change(screen.getByLabelText(/Description \/ Note/i), {
      target: { value: "Lunch - Campus canteen" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Transaction" }));

    expect(await screen.findByText("Lunch - Campus canteen")).toBeInTheDocument();
    await waitFor(() => {
      expect(refreshUser).toHaveBeenCalledTimes(1);
    });
  });

  it("edits and deletes a transaction with confirmation dialog", async () => {
    let items = [...sampleTransactions];

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/api/v1/categories")) {
        return { ok: true, status: 200, text: async () => JSON.stringify(sampleCategories) };
      }
      if (init?.method === "PATCH" && url.endsWith("/api/v1/transactions/103")) {
        const body = JSON.parse(String(init.body));
        items = items.map((item) =>
          item.id === 103 ? { ...item, amount: body.amount, description: body.description } : item,
        );
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(items.find((item) => item.id === 103)),
        };
      }
      if (init?.method === "DELETE" && url.endsWith("/api/v1/transactions/103")) {
        items = items.filter((item) => item.id !== 103);
        return { ok: true, status: 204, text: async () => "" };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify(items) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { refreshUser } = renderTransactionsPage();

    expect(await screen.findByText("Metro pass - Metrorex")).toBeInTheDocument();

    // Edit transaction
    fireEvent.click(screen.getByRole("button", { name: "Edit transaction Metro pass - Metrorex" }));
    fireEvent.change(screen.getByLabelText("Amount (RON)"), { target: { value: "85" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(await screen.findByText("-85.00 RON")).toBeInTheDocument();
    await waitFor(() => {
      expect(refreshUser).toHaveBeenCalledTimes(1);
    });

    // Delete transaction
    fireEvent.click(
      screen.getByRole("button", { name: "Delete transaction Metro pass - Metrorex" }),
    );
    expect(screen.getByRole("heading", { name: "Delete transaction?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(screen.queryByText("Metro pass - Metrorex")).not.toBeInTheDocument();
    });
  });

  it("paginates when more than 10 transactions are returned", async () => {
    const manyItems: TransactionItem[] = Array.from({ length: 12 }, (_, idx) => ({
      id: idx + 1,
      user_id: 1,
      category_id: 1,
      category: { id: 1, name: "Groceries", type: "expense" },
      amount: "10.00",
      transaction_date: `2026-11-${String(20 - idx).padStart(2, "0")}`,
      description: `Expense #${idx + 1}`,
      imported_from_csv: false,
      external_reference_id: null,
      created_at: "2026-11-01T10:00:00Z",
      updated_at: "2026-11-01T10:00:00Z",
    }));

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("/api/v1/categories")) {
          return { ok: true, status: 200, text: async () => JSON.stringify(sampleCategories) };
        }
        return { ok: true, status: 200, text: async () => JSON.stringify(manyItems) };
      }),
    );

    renderTransactionsPage();

    expect(await screen.findByText("Expense #1")).toBeInTheDocument();
    expect(screen.queryByText("Expense #11")).not.toBeInTheDocument();
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    expect(await screen.findByText("Expense #11")).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("previews an uploaded CSV, confirms import, reloads transactions, and refreshes user streak", async () => {
    let items = [...sampleTransactions];

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/api/v1/categories")) {
        return { ok: true, status: 200, text: async () => JSON.stringify(sampleCategories) };
      }
      if (init?.method === "POST" && url.endsWith("/api/v1/transactions/import/preview")) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              filename: "revolut.csv",
              source_format: "revolut",
              currency: "RON",
              total_rows_read: 2,
              valid_count: 1,
              duplicate_count: 1,
              error_count: 0,
              skipped_non_ron_count: 0,
              skipped_non_completed_count: 0,
              rows: [
                {
                  row_number: 2,
                  revolut_type: "Card Payment",
                  transaction_date: "2026-11-09",
                  type: "expense",
                  amount: "33.40",
                  fee: "0.00",
                  currency: "RON",
                  description: "Carrefour Express",
                  suggested_category_id: 1,
                  suggested_category_name: "Groceries",
                  external_reference_id: "rev:carrefour1",
                  is_duplicate: false,
                  duplicate_reason: null,
                  errors: [],
                },
                {
                  row_number: 3,
                  revolut_type: "Card Payment",
                  transaction_date: "2026-11-08",
                  type: "expense",
                  amount: "142.50",
                  fee: "0.00",
                  currency: "RON",
                  description: "Grocery shopping - Lidl",
                  suggested_category_id: 1,
                  suggested_category_name: "Groceries",
                  external_reference_id: "rev:lidl1",
                  is_duplicate: true,
                  duplicate_reason: "existing_transaction",
                  errors: [],
                },
              ],
            }),
        };
      }
      if (init?.method === "POST" && url.endsWith("/api/v1/transactions/import/confirm")) {
        const imported: TransactionItem = {
          id: 301,
          user_id: 1,
          category_id: 1,
          category: { id: 1, name: "Groceries", type: "expense" },
          amount: "33.40",
          transaction_date: "2026-11-09",
          description: "Carrefour Express",
          imported_from_csv: true,
          external_reference_id: "rev:carrefour1",
          created_at: "2026-11-09T12:00:00Z",
          updated_at: "2026-11-09T12:00:00Z",
        };
        items = [imported, ...items];
        return {
          ok: true,
          status: 201,
          text: async () =>
            JSON.stringify({
              imported_count: 1,
              skipped_duplicate_count: 0,
              transactions: [imported],
            }),
        };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify(items) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { refreshUser } = renderTransactionsPage();

    expect(await screen.findByText("Grocery shopping - Lidl")).toBeInTheDocument();

    const fileInput = screen.getByLabelText("Upload CSV bank statement");
    const csvFile = new File(["Type,Started Date\n"], "revolut.csv", { type: "text/csv" });
    fireEvent.change(fileInput, { target: { files: [csvFile] } });

    expect(await screen.findByRole("heading", { name: "Review CSV Import" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Import 1 Transaction" }));

    expect(await screen.findByText("Carrefour Express")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      'Imported 1 transaction from "revolut.csv".',
    );
    await waitFor(() => {
      expect(refreshUser).toHaveBeenCalledTimes(1);
    });
  });

  it("shows an error alert when CSV preview fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.includes("/api/v1/categories")) {
          return { ok: true, status: 200, text: async () => JSON.stringify(sampleCategories) };
        }
        if (init?.method === "POST" && url.endsWith("/api/v1/transactions/import/preview")) {
          return {
            ok: false,
            status: 400,
            text: async () =>
              JSON.stringify({
                detail: "Unsupported CSV format. Expected a Revolut export.",
              }),
          };
        }
        return { ok: true, status: 200, text: async () => JSON.stringify(sampleTransactions) };
      }),
    );

    renderTransactionsPage();

    expect(await screen.findByText("Grocery shopping - Lidl")).toBeInTheDocument();

    const fileInput = screen.getByLabelText("Upload CSV bank statement");
    const csvFile = new File(["Date,Value\n2026-01-01,10\n"], "bad.csv", { type: "text/csv" });
    fireEvent.change(fileInput, { target: { files: [csvFile] } });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unsupported CSV format. Expected a Revolut export.",
    );
  });

  it("filters transactions by a specific selected month", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/api/v1/categories")) {
        return { ok: true, status: 200, text: async () => JSON.stringify(sampleCategories) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify(sampleTransactions) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderTransactionsPage();

    expect(await screen.findByText("Grocery shopping - Lidl")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Date range"), {
      target: { value: "specific_month" },
    });

    const monthInput = screen.getByLabelText("Month");
    expect(monthInput).toBeInTheDocument();

    fireEvent.change(monthInput, { target: { value: "2024-02" } });

    await waitFor(() => {
      const txCalls = fetchMock.mock.calls
        .map(([url]) => String(url))
        .filter((url) => url.includes("/api/v1/transactions"));
      expect(
        txCalls.some(
          (url) => url.includes("start_date=2024-02-01") && url.includes("end_date=2024-02-29"),
        ),
      ).toBe(true);
    });
  });
});
