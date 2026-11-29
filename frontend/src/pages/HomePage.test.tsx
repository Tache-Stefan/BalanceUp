import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextValue } from "../context/authContext";
import { AuthProvider } from "../context/AuthProvider";
import { useAuth } from "../hooks/useAuth";
import type { AuthUser } from "../types/auth";
import { getLocalIsoDate } from "../utils/streak";
import { TOKEN_STORAGE_KEY } from "../utils/tokenStorage";
import { HomePage } from "./HomePage";

function buildUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 1,
    email: "maria@example.com",
    display_name: "Maria",
    role: "user",
    is_active: true,
    current_streak_days: 0,
    last_activity_date: null,
    created_at: "2026-11-26T12:00:00Z",
    ...overrides,
  };
}

function renderHomeWithAuth(overrides: Partial<AuthContextValue> = {}) {
  const value: AuthContextValue = {
    token: "test-jwt",
    user: buildUser(),
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn().mockResolvedValue(null),
    ...overrides,
  };

  return {
    value,
    ...render(
      <MemoryRouter>
        <AuthContext.Provider value={value}>
          <HomePage />
        </AuthContext.Provider>
      </MemoryRouter>,
    ),
  };
}

function mockHealthFetch(status = "ok") {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status }),
      text: async () => JSON.stringify({ status }),
    }),
  );
}

describe("HomePage", () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("renders the sidebar profile, 5-Day Streak logged today, and sign out action", async () => {
    mockHealthFetch("ok");
    const today = getLocalIsoDate();

    const { value } = renderHomeWithAuth({
      user: buildUser({
        display_name: "Maria",
        current_streak_days: 5,
        last_activity_date: today,
      }),
    });

    expect(screen.getByRole("heading", { name: "BalanceUp" })).toBeInTheDocument();
    expect(screen.getByText("Maria")).toBeInTheDocument();
    expect(screen.getByText("Student / User")).toBeInTheDocument();
    expect(screen.getByText("5-Day Streak")).toBeInTheDocument();
    expect(screen.getByTitle("Today's activity is logged. Your streak is safe!")).toHaveAttribute(
      "data-status",
      "logged",
    );

    await waitFor(() => {
      expect(screen.getByText("ok")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(value.logout).toHaveBeenCalledTimes(1);
  });

  it("renders 0-Day Streak for a new user with no activity yet", async () => {
    mockHealthFetch("ok");

    renderHomeWithAuth({
      user: buildUser({
        current_streak_days: 0,
        last_activity_date: null,
      }),
    });

    expect(screen.getByText("0-Day Streak")).toBeInTheDocument();
    expect(
      screen.getByTitle("Log a transaction today to start your daily streak."),
    ).toHaveAttribute("data-status", "inactive");

    await waitFor(() => {
      expect(screen.getByText("ok")).toBeInTheDocument();
    });
  });

  it("renders a loading streak skeleton while auth session is loading", async () => {
    mockHealthFetch("ok");

    renderHomeWithAuth({
      user: null,
      isLoading: true,
    });

    expect(screen.getByRole("status", { name: "Loading streak" })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("ok")).toBeInTheDocument();
    });
  });

  it("updates the displayed streak when refreshUser fetches updated /auth/me data", async () => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, "active-jwt");
    const today = getLocalIsoDate();

    let meCallCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith("/api/v1/auth/me")) {
          meCallCount += 1;
          const user =
            meCallCount === 1
              ? buildUser({ current_streak_days: 0, last_activity_date: null })
              : buildUser({ current_streak_days: 1, last_activity_date: today });
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify(user),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: "ok" }),
          text: async () => JSON.stringify({ status: "ok" }),
        };
      }),
    );

    function RefreshTrigger() {
      const { refreshUser } = useAuth();
      return (
        <button type="button" onClick={() => void refreshUser()}>
          Refresh streak
        </button>
      );
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <HomePage />
          <RefreshTrigger />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText("0-Day Streak")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Refresh streak" }));

    expect(await screen.findByText("1-Day Streak")).toBeInTheDocument();
  });
});
