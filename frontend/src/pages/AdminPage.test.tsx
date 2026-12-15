import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextValue } from "../context/authContext";
import * as adminService from "../services/adminService";
import type {
  AdminCategoryItem,
  AdminGamificationRules,
  AdminPlatformStats,
  AdminUserListResponse,
} from "../types/admin";
import type { AuthUser } from "../types/auth";
import { AdminPage } from "./AdminPage";

vi.mock("../services/adminService");

const MOCK_STATS: AdminPlatformStats = {
  total_users: 1240,
  active_users: 1235,
  suspended_users: 5,
  student_count: 1220,
  moderator_count: 18,
  admin_count: 2,
  pending_moderators_count: 1,
  total_transactions: 8420,
  transactions_this_month: 940,
  transactions_growth_pct: 14,
  active_streaks_count: 642,
  gamification_participation_pct: 78,
};

const MOCK_USERS: AdminUserListResponse = {
  items: [
    {
      id: 2,
      email: "maria@student.unibuc.ro",
      display_name: "Maria Popescu",
      role: "user",
      is_active: true,
      current_streak_days: 5,
      created_at: "2026-10-12T00:00:00Z",
      moderator_profile: null,
    },
    {
      id: 3,
      email: "alex@adviser.ro",
      display_name: "Alex Popescu",
      role: "moderator",
      is_active: true,
      current_streak_days: 10,
      created_at: "2026-10-14T00:00:00Z",
      moderator_profile: {
        verification_status: "pending",
        accreditation_details: "CFA Level II, License #992",
        specialization: "Student Budgeting",
        experience_years: 5,
        verified_at: null,
        attachments: [
          {
            id: 77,
            filename: "cfa-license.pdf",
            content_type: "application/pdf",
            size_bytes: 2048,
            uploaded_at: "2026-10-14T00:00:00Z",
          },
        ],
      },
    },
  ],
  total: 2,
  page: 1,
  page_size: 6,
  total_pages: 1,
};

const MOCK_CATEGORIES: AdminCategoryItem[] = [
  {
    id: 1,
    name: "Food & Dining",
    type: "expense",
    is_active: true,
    created_at: "2026-10-01T00:00:00Z",
  },
  {
    id: 2,
    name: "Education",
    type: "expense",
    is_active: true,
    created_at: "2026-10-01T00:00:00Z",
  },
  {
    id: 3,
    name: "Other Expense",
    type: "expense",
    is_active: true,
    created_at: "2026-10-01T00:00:00Z",
  },
];

const MOCK_RULES: AdminGamificationRules = {
  monthly_budget_reward_points: 50,
  weekly_challenge_reward_points: 20,
  bronze_points: 100,
  silver_points: 300,
  gold_points: 600,
  badges: [],
};

function renderAdminPage(role: AuthUser["role"] = "admin") {
  const user: AuthUser = {
    id: 1,
    email: `${role}@balanceup.app`,
    display_name: role === "admin" ? "BalanceUp Admin" : "Maria",
    role,
    is_active: true,
    current_streak_days: 0,
    last_activity_date: null,
    created_at: "2026-09-01T00:00:00Z",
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
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/" element={<div>Dashboard Redirect</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("AdminPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminService.getAdminStats).mockResolvedValue(MOCK_STATS);
    vi.mocked(adminService.listAdminUsers).mockResolvedValue(MOCK_USERS);
    vi.mocked(adminService.listAdminCategories).mockResolvedValue(MOCK_CATEGORIES);
    vi.mocked(adminService.getAdminGamificationRules).mockResolvedValue(MOCK_RULES);
    vi.mocked(adminService.createAdminCategory).mockResolvedValue({
      id: 99,
      name: "Pet Care",
      type: "expense",
      is_active: true,
      created_at: "2026-12-04T00:00:00Z",
    });
    vi.mocked(adminService.updateAdminGamificationRules).mockResolvedValue({
      ...MOCK_RULES,
      monthly_budget_reward_points: 60,
      bronze_points: 120,
    });
    vi.mocked(adminService.updateAdminUser).mockResolvedValue({
      ...MOCK_USERS.items[0],
      is_active: false,
    });
    vi.mocked(adminService.deleteAdminCategory).mockResolvedValue(undefined);
    vi.mocked(adminService.downloadAdminAdvisorAttachment).mockResolvedValue(undefined);
  });

  it("shows explicit access denied feedback for non-admin users", () => {
    renderAdminPage("user");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Access Denied" })).toBeInTheDocument();
    expect(screen.getByText(/You do not have permission to access/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Dashboard" })).toHaveAttribute("href", "/");
    expect(adminService.getAdminStats).not.toHaveBeenCalled();
  });

  it("shows explicit access denied feedback for moderators as well", () => {
    renderAdminPage("moderator");
    expect(screen.getByRole("heading", { name: "Access Denied" })).toBeInTheDocument();
    expect(screen.getByText(/Financial Advisor \(Moderator\)/i)).toBeInTheDocument();
    expect(adminService.getAdminStats).not.toHaveBeenCalled();
  });

  it("renders KPI stats, user table, categories, and saves gamification rules", async () => {
    renderAdminPage("admin");

    expect(await screen.findByText(/1,240 Accounts/i)).toBeInTheDocument();
    expect(screen.getByText(/8,420 Transactions Logged/i)).toBeInTheDocument();
    expect(screen.getByText(/642 Active Streaks/i)).toBeInTheDocument();
    expect(screen.getByText("Maria Popescu")).toBeInTheDocument();
    expect(screen.getByText("Food & Dining")).toBeInTheDocument();
    expect(screen.getByText("Other Expense")).toBeInTheDocument();
    expect(screen.getByText("Default")).toBeInTheDocument();

    // Delete a non-protected global category
    const deleteButtons = screen.getAllByRole("button", { name: "Delete" });
    expect(deleteButtons).toHaveLength(2);
    fireEvent.click(deleteButtons[0]);
    await waitFor(() => {
      expect(adminService.deleteAdminCategory).toHaveBeenCalledWith(1);
    });

    // Add a new global category
    fireEvent.change(screen.getByLabelText(/New category name/i), {
      target: { value: "Pet Care" },
    });
    fireEvent.click(screen.getByRole("button", { name: /\+ Add Category/i }));

    await waitFor(() => {
      expect(adminService.createAdminCategory).toHaveBeenCalledWith("Pet Care", "expense");
    });

    // Update gamification configuration
    fireEvent.change(screen.getByLabelText(/Monthly Budget Under Limit Reward/i), {
      target: { value: "60" },
    });
    fireEvent.change(screen.getByLabelText(/Bronze tier points/i), {
      target: { value: "120" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Configuration/i }));

    await waitFor(() => {
      expect(adminService.updateAdminGamificationRules).toHaveBeenCalledWith({
        monthly_budget_reward_points: 60,
        weekly_challenge_reward_points: 20,
        bronze_points: 120,
        silver_points: 300,
        gold_points: 600,
      });
    });

    // Open accreditation review modal and download attachment
    const manageButtons = screen.getAllByRole("button", { name: /Manage/i });
    fireEvent.click(manageButtons[1]);
    fireEvent.click(screen.getByRole("menuitem", { name: /Review Accreditation/i }));

    expect(screen.getByText("cfa-license.pdf")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download" }));
    await waitFor(() => {
      expect(adminService.downloadAdminAdvisorAttachment).toHaveBeenCalledWith(
        3,
        77,
        "cfa-license.pdf",
      );
    });
  });
});
