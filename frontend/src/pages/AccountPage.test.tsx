import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextValue } from "../context/authContext";
import * as authService from "../services/authService";
import * as categoryService from "../services/categoryService";
import type { AuthUser } from "../types/auth";
import type { CategoryItem } from "../types/budget";
import { AccountPage } from "./AccountPage";

vi.mock("../services/authService");
vi.mock("../services/categoryService");

const MOCK_USER: AuthUser = {
  id: 7,
  email: "andra@student.ro",
  display_name: "Andra",
  role: "user",
  is_active: true,
  current_streak_days: 5,
  last_activity_date: null,
  created_at: "2026-11-01T00:00:00Z",
};

const MOCK_CATEGORIES: CategoryItem[] = [
  {
    id: 1,
    user_id: null,
    name: "Groceries",
    type: "expense",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
  {
    id: 10,
    user_id: 7,
    name: "Coffee & Matcha",
    type: "expense",
    is_active: true,
    created_at: "2026-11-15T00:00:00Z",
  },
];

function renderAccountPage() {
  const logout = vi.fn();
  const refreshUser = vi.fn().mockResolvedValue(MOCK_USER);

  const authValue: AuthContextValue = {
    user: MOCK_USER,
    token: "jwt-token",
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout,
    refreshUser,
  };

  const view = render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={["/account"]}>
        <Routes>
          <Route path="/account" element={<AccountPage />} />
          <Route path="/login" element={<div>Login Screen</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );

  return { ...view, logout, refreshUser };
}

describe("AccountPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(categoryService.listManageableCategories).mockResolvedValue(MOCK_CATEGORIES);
    vi.mocked(authService.updateAccount).mockResolvedValue({
      ...MOCK_USER,
      display_name: "Andra C.",
    });
    vi.mocked(authService.changePassword).mockResolvedValue(null);
    vi.mocked(authService.deleteAccount).mockResolvedValue({
      status: "deleted",
      message: "Account deleted.",
    });
    vi.mocked(categoryService.createPersonalCategory).mockResolvedValue({
      id: 11,
      user_id: 7,
      name: "Books",
      type: "expense",
      is_active: true,
      created_at: "2026-12-06T00:00:00Z",
    });
    vi.mocked(categoryService.updatePersonalCategory).mockResolvedValue({
      ...MOCK_CATEGORIES[1],
      name: "Matcha Bar",
    });
    vi.mocked(categoryService.deletePersonalCategory).mockResolvedValue(null);
  });

  it("renders Account & Security and Manage Categories tabs only, and updates profile & password", async () => {
    const { refreshUser } = renderAccountPage();

    const accountLink = screen.getByRole("link", { name: "My Account" });
    expect(accountLink).toHaveAttribute("href", "/account");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();

    expect(screen.getByRole("tab", { name: /Account & Security/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Manage Categories/i })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Preferences/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Display Name"), { target: { value: "Andra C." } });
    fireEvent.click(screen.getByRole("button", { name: "Save Profile" }));

    await waitFor(() => {
      expect(authService.updateAccount).toHaveBeenCalledWith({ display_name: "Andra C." });
      expect(refreshUser).toHaveBeenCalled();
    });
    expect(await screen.findByText("Account details updated.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Current Password"), {
      target: { value: "OldPassword123!" },
    });
    fireEvent.change(screen.getByLabelText("New Password"), {
      target: { value: "NewPassword123!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm New Password"), {
      target: { value: "NewPassword123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));

    await waitFor(() => {
      expect(authService.changePassword).toHaveBeenCalledWith({
        current_password: "OldPassword123!",
        new_password: "NewPassword123!",
      });
    });
    expect(await screen.findByText("Password updated successfully.")).toBeInTheDocument();
  });

  it("manages personal categories (create, rename, and delete)", async () => {
    renderAccountPage();

    fireEvent.click(screen.getByRole("tab", { name: "Manage Categories" }));
    expect(await screen.findByText("Coffee & Matcha")).toBeInTheDocument();
    expect(screen.getByText("Groceries")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("New personal category name"), {
      target: { value: "Books" },
    });
    fireEvent.click(screen.getByRole("button", { name: "+ Add Category" }));

    await waitFor(() => {
      expect(categoryService.createPersonalCategory).toHaveBeenCalledWith({
        name: "Books",
        type: "expense",
      });
    });
    expect(await screen.findByText("Books")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Rename" })[0]);
    fireEvent.change(screen.getByLabelText("Rename Coffee & Matcha"), {
      target: { value: "Matcha Bar" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(categoryService.updatePersonalCategory).toHaveBeenCalledWith(10, {
        name: "Matcha Bar",
      });
    });
    expect(await screen.findByText("Matcha Bar")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]);
    await waitFor(() => {
      expect(categoryService.deletePersonalCategory).toHaveBeenCalledWith(10);
    });
    await waitFor(() => {
      expect(screen.queryByText("Matcha Bar")).not.toBeInTheDocument();
    });
  });

  it("opens a two-step confirmation flow before deleting the account", async () => {
    const { logout } = renderAccountPage();

    expect(
      screen.getByText(
        /Permanently delete your account and personal financial data\. Some published content and activity records may be retained in anonymized form\. This action cannot be undone\./i,
      ),
    ).toBeInTheDocument();

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Step 1: Warning dialog
    fireEvent.click(screen.getByRole("button", { name: "Delete Account" }));
    expect(screen.getByRole("dialog", { name: "Delete your account?" })).toBeInTheDocument();
    expect(
      screen.getByText(
        /You will lose access to your account and personal financial data, including your transactions, budgets, and progress\./i,
      ),
    ).toBeInTheDocument();

    // Closing via Cancel does not delete the account
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(authService.deleteAccount).not.toHaveBeenCalled();

    // Re-open -> Continue -> Step 2: Password confirmation dialog
    fireEvent.click(screen.getByRole("button", { name: "Delete Account" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    const dialog = screen.getByRole("dialog", { name: "Confirm account deletion" });
    expect(dialog).toBeInTheDocument();
    expect(
      screen.getByText(
        /For your security, please enter your password to confirm that you want to permanently delete your account\./i,
      ),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "MyPassword123!" },
    });
    const modalDeleteButton = dialog.querySelector('button[type="submit"]') as HTMLButtonElement;
    fireEvent.click(modalDeleteButton);

    await waitFor(() => {
      expect(authService.deleteAccount).toHaveBeenCalledWith({ password: "MyPassword123!" });
      expect(logout).toHaveBeenCalled();
    });
    expect(await screen.findByText("Login Screen")).toBeInTheDocument();
  });
});
