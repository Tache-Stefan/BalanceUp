import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextValue } from "../context/authContext";
import * as articleService from "../services/articleService";
import type { ArticleItem, ArticleListResponse } from "../types/article";
import type { AuthUser } from "../types/auth";
import { ArticlesPage } from "./ArticlesPage";

vi.mock("../services/articleService");

const MOCK_ARTICLES: ArticleItem[] = [
  {
    id: 1,
    author_id: 10,
    author_name: "Financial Education Team",
    title: "Fixed vs. Variable Expenses: How to Prioritize Needs Over Wants",
    topic: "Basics",
    reading_time_minutes: 4,
    excerpt:
      "Learn the 50/30/20 rule adapted for student incomes and how to avoid impulse purchases.",
    content:
      "## 1. The Difference That Saves You Money\n\nFixed costs stay about the same each month.\n\n> Actionable Habit: Review your last 5 transactions in BalanceUp.",
    status: "published",
    published_at: "2026-11-15T10:00:00Z",
    created_at: "2026-11-15T10:00:00Z",
    updated_at: "2026-11-15T10:00:00Z",
  },
  {
    id: 2,
    author_id: 10,
    author_name: "Financial Education Team",
    title: "How to Build Your First 1,000 RON Emergency Buffer",
    topic: "Saving",
    reading_time_minutes: 3,
    excerpt: "Step-by-step method to save small amounts without feeling restricted.",
    content: "## Start Small\n\nSave 50 RON per week into a dedicated savings goal.",
    status: "published",
    published_at: "2026-11-10T10:00:00Z",
    created_at: "2026-11-10T10:00:00Z",
    updated_at: "2026-11-10T10:00:00Z",
  },
];

const MOCK_LIST_RESPONSE: ArticleListResponse = {
  items: MOCK_ARTICLES,
  published_count: 2,
  draft_count: 1,
};

function renderArticlesPage(role: AuthUser["role"] = "user", userId = 10) {
  const user: AuthUser = {
    id: userId,
    email: `${role}@balanceup.app`,
    display_name: role === "moderator" ? "Mihai Radulescu" : "Maria",
    role,
    is_active: true,
    current_streak_days: 5,
    last_activity_date: "2026-12-04",
    created_at: "2026-11-01T00:00:00Z",
  };

  const authValue: AuthContextValue = {
    user,
    token: "test-token",
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  };

  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={["/articles"]}>
        <ArticlesPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("ArticlesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(articleService.listArticles).mockResolvedValue(MOCK_LIST_RESPONSE);
    vi.mocked(articleService.createArticle).mockResolvedValue({
      ...MOCK_ARTICLES[0],
      id: 99,
      title: "5 Practical Ways to Cut Down on Food Delivery",
      status: "published",
    });
  });

  it("renders featured Editor's Pick, article grid, and reader modal for regular users", async () => {
    renderArticlesPage("user", 1);

    expect(await screen.findByText(/Fixed vs\. Variable Expenses/i)).toBeInTheDocument();
    expect(
      screen.getByText(/How to Build Your First 1,000 RON Emergency Buffer/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /\+ New Article/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Read Article/i }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/1\. The Difference That Saves You Money/i)).toBeInTheDocument();
    expect(screen.getByText(/Actionable Habit:/i)).toBeInTheDocument();
    expect(screen.getByText(/You completed this educational guide!/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Done & Close/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("unlocks moderator controls and creates a new article via the editor modal", async () => {
    renderArticlesPage("moderator", 10);

    expect(await screen.findByText(/Role: Content Moderator/i)).toBeInTheDocument();
    expect(await screen.findByText(/2 Published/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /\+ New Article/i }));
    expect(screen.getByText(/Create New Educational Article/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Article Title/i), {
      target: { value: "5 Practical Ways to Cut Down on Food Delivery" },
    });
    fireEvent.change(screen.getByLabelText(/Category/i), {
      target: { value: "Student Life" },
    });
    expect(screen.queryByLabelText(/Estimated Reading Time/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Content/i), {
      target: { value: "Plan three quick meals each week to avoid impulsive delivery orders." },
    });
    expect(screen.getByTestId("article-reading-time-estimate")).toHaveTextContent("1 min read");

    fireEvent.click(screen.getByRole("button", { name: /Publish Article/i }));

    await waitFor(() => {
      expect(articleService.createArticle).toHaveBeenCalledWith({
        title: "5 Practical Ways to Cut Down on Food Delivery",
        topic: "Student Life",
        content: "Plan three quick meals each week to avoid impulsive delivery orders.",
        status: "published",
      });
    });
  });

  it("filters articles instantaneously when clicking topic tabs without refetching", async () => {
    renderArticlesPage("user", 1);

    await screen.findByText(/Fixed vs\. Variable Expenses/i);
    expect(
      screen.getByText(/How to Build Your First 1,000 RON Emergency Buffer/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Saving" }));

    expect(screen.queryByText(/Fixed vs\. Variable Expenses/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/How to Build Your First 1,000 RON Emergency Buffer/i),
    ).toBeInTheDocument();
    expect(articleService.listArticles).toHaveBeenCalledTimes(1);
  });
});
