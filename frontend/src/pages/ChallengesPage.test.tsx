import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextValue } from "../context/authContext";
import type { AuthUser, UserRole } from "../types/auth";
import type { CategoryItem } from "../types/budget";
import type {
  GamificationOverview,
  ManagedChallengeDetail,
  ModeratorChallengesOverview,
} from "../types/gamification";
import { ChallengesPage } from "./ChallengesPage";

function buildUser(role: UserRole = "user"): AuthUser {
  return {
    id: role === "moderator" ? 2 : 1,
    email: role === "moderator" ? "advisor@example.com" : "maria@example.com",
    display_name: role === "moderator" ? "Advisor Alex" : "Maria",
    role,
    is_active: true,
    current_streak_days: 5,
    last_activity_date: "2026-12-04",
    created_at: "2026-11-01T10:00:00Z",
  };
}

const sampleCategories: CategoryItem[] = [
  {
    id: 8,
    user_id: null,
    name: "Food Delivery & Dining",
    type: "expense",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
  {
    id: 10,
    user_id: null,
    name: "Shopping",
    type: "expense",
    is_active: true,
    created_at: "2026-11-01T00:00:00Z",
  },
];

const sampleOverview: GamificationOverview = {
  total_points: 240,
  current_streak_days: 5,
  last_activity_date: "2026-12-04",
  completed_challenges_count: 1,
  next_badge_milestone: {
    badge_id: 2,
    badge_name: "Budget Master",
    target_points: 300,
    current_points: 240,
    points_to_go: 60,
    progress_percentage: 80,
    track_max_points: 600,
  },
  active_challenges: [
    {
      id: 101,
      user_id: 1,
      challenge_id: 11,
      title: "7 Days Without Food Delivery",
      description: "Cook at home for 7 days.",
      category_id: 8,
      category_name: "Food Delivery & Dining",
      max_amount: "0.00",
      duration_days: 7,
      points_reward: 20,
      filter_tag: "weekly",
      started_at: "2026-11-30T10:00:00Z",
      ends_at: "2026-12-07T10:00:00Z",
      status: "active",
      finished_at: null,
      elapsed_days: 4,
      remaining_days: 3,
      spent_amount: "0.00",
      progress_percentage: 57,
    },
  ],
  past_challenges: [],
  monthly_routine: {
    current_month: "2026-12-01",
    previous_month: "2026-11-01",
    has_defined_budgets: true,
    defined_budgets_count: 3,
    has_transactions_this_month: true,
    is_within_budget: true,
    total_budget_limit: "1500.00",
    total_budget_spent: "600.00",
    overall_budget_percentage: 40,
    reward_points: 50,
    previous_month_awarded: true,
  },
  explore_challenges: [
    {
      id: 21,
      created_by: 2,
      title: "Zero-Impulse Week",
      description: "Limit shopping expenses to zero non-essential items for 7 days.",
      category_id: 10,
      category_name: "Shopping",
      max_amount: "0.00",
      duration_days: 7,
      available_from: "2026-12-01",
      available_until: "2026-12-31",
      points_reward: 20,
      is_active: true,
      filter_tag: "weekly",
      is_joined: false,
      user_challenge_status: null,
      created_at: "2026-12-01T00:00:00Z",
    },
    {
      id: 22,
      created_by: 2,
      title: "Mindful Shopping Month",
      description: "Keep shopping under 300 RON for 30 days.",
      category_id: 10,
      category_name: "Shopping",
      max_amount: "300.00",
      duration_days: 30,
      available_from: "2026-12-01",
      available_until: "2026-12-31",
      points_reward: 35,
      is_active: true,
      filter_tag: "monthly",
      is_joined: false,
      user_challenge_status: null,
      created_at: "2026-12-01T00:00:00Z",
    },
    {
      id: 23,
      created_by: 2,
      title: "Budget Guardian",
      description: "Stay under 100% on all set category budgets this month.",
      category_id: null,
      category_name: null,
      max_amount: "1500.00",
      duration_days: 30,
      available_from: "2026-12-01",
      available_until: "2026-12-31",
      points_reward: 50,
      is_active: true,
      filter_tag: "budgeting",
      is_joined: false,
      user_challenge_status: null,
      created_at: "2026-12-01T00:00:00Z",
    },
  ],
  badges: [
    {
      id: 1,
      name: "Novice Saver",
      description: "Unlocked by reaching the 100 Points milestone.",
      icon: "piggy-bank",
      criteria_type: "points",
      criteria_value: 100,
      current_value: 240,
      progress_percentage: 100,
      is_unlocked: true,
      awarded_at: "2026-11-02T12:00:00Z",
    },
    {
      id: 2,
      name: "Budget Master",
      description: "Unlocked by reaching the 300 Points milestone.",
      icon: "award",
      criteria_type: "points",
      criteria_value: 300,
      current_value: 240,
      progress_percentage: 80,
      is_unlocked: false,
      awarded_at: null,
    },
    {
      id: 3,
      name: "Financial Guru",
      description: "Unlocked by reaching the 600 Points milestone.",
      icon: "trophy",
      criteria_type: "points",
      criteria_value: 600,
      current_value: 240,
      progress_percentage: 40,
      is_unlocked: false,
      awarded_at: null,
    },
    {
      id: 4,
      name: "7-Day Streak",
      description: "Maintain a 7-day active streak.",
      icon: "flame",
      criteria_type: "streak_days",
      criteria_value: 7,
      current_value: 5,
      progress_percentage: 71.4,
      is_unlocked: false,
      awarded_at: null,
    },
  ],
};

function renderChallengesPage(role: UserRole = "user") {
  const authValue: AuthContextValue = {
    token: "test-jwt",
    user: buildUser(role),
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn().mockResolvedValue(null),
  };

  return render(
    <MemoryRouter initialEntries={["/challenges"]}>
      <AuthContext.Provider value={authValue}>
        <ChallengesPage />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

describe("ChallengesPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders overview, hides moderator button for regular user, and filters catalog tabs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(sampleOverview),
      }),
    );

    renderChallengesPage("user");

    await waitFor(() => {
      expect(screen.getByText(/Next Badge Unlock: Budget Master at 300 pts/)).toBeInTheDocument();
    });

    expect(screen.getByText("5-Day Active Streak")).toBeInTheDocument();
    expect(screen.getByText("240 Points")).toBeInTheDocument();
    expect(screen.getByText("7 Days Without Food Delivery")).toBeInTheDocument();
    expect(screen.getByText("Monthly Budget Champion")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /\+ Create Challenge/i })).not.toBeInTheDocument();

    // Filter tabs: Weekly -> Monthly -> Budgeting -> All
    fireEvent.click(screen.getByRole("tab", { name: "Weekly" }));
    expect(screen.getByText("Zero-Impulse Week")).toBeInTheDocument();
    expect(screen.queryByText("Mindful Shopping Month")).not.toBeInTheDocument();
    expect(screen.queryByText("Budget Guardian")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Budgeting" }));
    expect(screen.getByText("Budget Guardian")).toBeInTheDocument();
    expect(screen.queryByText("Zero-Impulse Week")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "All" }));
    expect(screen.getByText("Zero-Impulse Week")).toBeInTheDocument();
    expect(screen.getByText("Mindful Shopping Month")).toBeInTheDocument();
    expect(screen.getByText("Budget Guardian")).toBeInTheDocument();
  });

  it("joins a challenge and refreshes overview", async () => {
    let joined = false;
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/api/v1/challenges/21/join") && init?.method === "POST") {
        joined = true;
        return {
          ok: true,
          status: 201,
          text: async () => JSON.stringify({ id: 200, challenge_id: 21, status: "active" }),
        };
      }
      const nextOverview: GamificationOverview = joined
        ? {
            ...sampleOverview,
            explore_challenges: sampleOverview.explore_challenges.filter((c) => c.id !== 21),
            active_challenges: [
              ...sampleOverview.active_challenges,
              {
                id: 200,
                user_id: 1,
                challenge_id: 21,
                title: "Zero-Impulse Week",
                description: "Limit shopping expenses.",
                category_id: 10,
                category_name: "Shopping",
                max_amount: "0.00",
                duration_days: 7,
                points_reward: 20,
                filter_tag: "weekly",
                started_at: "2026-12-04T10:00:00Z",
                ends_at: "2026-12-11T10:00:00Z",
                status: "active",
                finished_at: null,
                elapsed_days: 0,
                remaining_days: 7,
                spent_amount: "0.00",
                progress_percentage: 0,
              },
            ],
          }
        : sampleOverview;

      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(nextOverview),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderChallengesPage("user");

    await waitFor(() => {
      expect(screen.getByText("Zero-Impulse Week")).toBeInTheDocument();
    });

    const joinButtons = screen.getAllByRole("button", { name: "Join Challenge" });
    fireEvent.click(joinButtons[0]);

    await waitFor(() => {
      expect(screen.getByText("In Progress (2) + Monthly Routine")).toBeInTheDocument();
    });
  });

  it("opens milestones modal and badge details modal", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(sampleOverview),
      }),
    );

    renderChallengesPage("user");

    await waitFor(() => {
      expect(screen.getByText("Your Badges & Milestones")).toBeInTheDocument();
    });

    // Open full milestones modal
    fireEvent.click(screen.getByRole("button", { name: /View all milestones/i }));
    expect(screen.getByText("All Badges & Milestones")).toBeInTheDocument();
    expect(screen.getByText("7-Day Streak")).toBeInTheDocument();

    // Click Novice Saver inside the modal to inspect Badge Details
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Novice Saver/i }));
    expect(screen.getByText("Badge Details")).toBeInTheDocument();
    expect(screen.getByText("Current Balance: 240 Points")).toBeInTheDocument();

    // Navigate back and close
    fireEvent.click(within(dialog).getByRole("button", { name: /All milestones/i }));
    expect(screen.getByText("All Badges & Milestones")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders moderator Challenges Management view, filters status tabs, creates, views details, and ends challenges early", async () => {
    const sampleManagedOverview: ModeratorChallengesOverview = {
      summary: {
        active_challenges_count: 1,
        total_participants_count: 142,
        new_participants_this_week: 28,
        completion_rate: 68,
        all_count: 3,
        active_count: 1,
        upcoming_count: 1,
        completed_count: 1,
      },
      challenges: [
        {
          id: 31,
          created_by: 2,
          title: "7 Days Without Food Delivery",
          description: "No food delivery expenses allowed.",
          category_id: 8,
          category_name: "Food Delivery & Dining",
          max_amount: "0.00",
          duration_days: 7,
          available_from: "2026-11-03",
          available_until: "2026-11-10",
          points_reward: 20,
          is_active: true,
          filter_tag: "weekly",
          status: "active",
          participants_count: 142,
          on_track_count: 98,
          completed_count: 0,
          failed_count: 44,
          participant_previews: [
            { user_id: 1, display_name: "Maria Pop" },
            { user_id: 3, display_name: "Andrei M." },
          ],
          created_at: "2026-11-01T10:00:00Z",
        },
        {
          id: 32,
          created_by: 2,
          title: "No Coffee Shop Week",
          description: "Brew coffee at home for 7 days.",
          category_id: null,
          category_name: null,
          max_amount: "0.00",
          duration_days: 7,
          available_from: "2026-11-16",
          available_until: "2026-11-23",
          points_reward: 20,
          is_active: true,
          filter_tag: "weekly",
          status: "upcoming",
          participants_count: 0,
          on_track_count: 0,
          completed_count: 0,
          failed_count: 0,
          participant_previews: [],
          created_at: "2026-11-02T10:00:00Z",
        },
        {
          id: 33,
          created_by: 2,
          title: "Budget Guardian",
          description: "Stay under all category budgets.",
          category_id: null,
          category_name: null,
          max_amount: "1500.00",
          duration_days: 31,
          available_from: "2026-10-01",
          available_until: "2026-11-01",
          points_reward: 50,
          is_active: false,
          filter_tag: "budgeting",
          status: "completed",
          participants_count: 96,
          on_track_count: 0,
          completed_count: 65,
          failed_count: 31,
          participant_previews: [{ user_id: 1, display_name: "Maria Pop" }],
          created_at: "2026-10-01T10:00:00Z",
        },
      ],
    };

    const sampleDetail: ManagedChallengeDetail = {
      ...sampleManagedOverview.challenges[0],
      participants: [
        {
          id: 501,
          user_id: 1,
          display_name: "Maria Pop",
          email: "maria@example.com",
          status: "active",
          started_at: "2026-11-03T10:00:00Z",
          ends_at: "2026-11-10T10:00:00Z",
          finished_at: null,
          elapsed_days: 4,
          remaining_days: 3,
          spent_amount: "0.00",
          progress_percentage: 57,
        },
      ],
    };

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/api/v1/categories")) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(sampleCategories),
        };
      }
      if (url.endsWith("/api/v1/challenges/31/manage")) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(sampleDetail),
        };
      }
      if (url.endsWith("/api/v1/challenges/31/end") && init?.method === "POST") {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              ...sampleManagedOverview.challenges[0],
              status: "completed",
              is_active: false,
            }),
        };
      }
      if (url.endsWith("/api/v1/challenges") && init?.method === "POST") {
        return {
          ok: true,
          status: 201,
          text: async () =>
            JSON.stringify({
              id: 55,
              created_by: 2,
              title: "Coffee Break Challenge",
              description: "No coffee shop visits.",
              category_id: 8,
              category_name: "Food Delivery & Dining",
              max_amount: "0.00",
              duration_days: 8,
              available_from: "2026-12-07",
              available_until: "2026-12-14",
              points_reward: 30,
              is_active: true,
              filter_tag: "weekly",
              is_joined: false,
              user_challenge_status: null,
              created_at: "2026-12-07T12:00:00Z",
            }),
        };
      }
      if (url.includes("/api/v1/challenges/manage")) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(sampleManagedOverview),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(sampleOverview),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderChallengesPage("moderator");

    await waitFor(() => {
      expect(screen.getByText("Challenges Created by You")).toBeInTheDocument();
    });

    expect(screen.getByText("1 Running")).toBeInTheDocument();
    expect(screen.getByText("142 Students")).toBeInTheDocument();
    expect(screen.getByText("68% Success")).toBeInTheDocument();
    expect(screen.getByText("7 Days Without Food Delivery")).toBeInTheDocument();
    expect(screen.getByText("Opens Nov 16")).toBeInTheDocument();
    expect(screen.getByText("Not started")).toBeInTheDocument();

    // Filter tabs: Upcoming -> All
    fireEvent.click(screen.getByRole("tab", { name: "Upcoming (1)" }));
    expect(screen.getByText("No Coffee Shop Week")).toBeInTheDocument();
    expect(screen.queryByText("7 Days Without Food Delivery")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "All (3)" }));
    expect(screen.getByText("7 Days Without Food Delivery")).toBeInTheDocument();

    // View Details modal
    const viewDetailsButtons = screen.getAllByRole("button", { name: "View Details" });
    fireEvent.click(viewDetailsButtons[0]);
    await waitFor(() => {
      expect(screen.getByText("Enrolled Students (1)")).toBeInTheDocument();
    });
    expect(screen.getByText("maria@example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    // Open Create Periodic Challenge modal and launch
    fireEvent.click(screen.getByRole("button", { name: /\+ Create New Challenge/i }));
    expect(screen.getByText("Create Periodic Challenge")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Challenge Title"), {
      target: { value: "Coffee Break Challenge" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Increase duration" }));
    expect(screen.getByText("8 days")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Point Reward"), {
      target: { value: "30" },
    });
    fireEvent.change(screen.getByLabelText("Max Spending Limit"), {
      target: { value: "50" },
    });
    fireEvent.change(screen.getByLabelText("Short Description / Rule"), {
      target: { value: "Spend at most 50 RON on coffee." },
    });

    fireEvent.click(screen.getByRole("button", { name: "Launch Challenge" }));

    await waitFor(() => {
      expect(screen.queryByText("Create Periodic Challenge")).not.toBeInTheDocument();
    });

    const postCall = fetchMock.mock.calls.find(
      ([url, init]) => url === "http://localhost:8000/api/v1/challenges" && init?.method === "POST",
    );
    expect(postCall).toBeDefined();
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({
      title: "Coffee Break Challenge",
      duration_days: 8,
      points_reward: 30,
      max_amount: "50.00",
    });

    // End Early action
    fireEvent.click(screen.getByRole("button", { name: "End Early" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "http://localhost:8000/api/v1/challenges/31/end",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });
});
