import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StreakCard } from "./StreakCard";

const REFERENCE_TODAY = new Date(2026, 10, 29, 14, 0, 0); // 2026-11-29 local time

describe("StreakCard", () => {
  it("renders a clean loading skeleton when isLoading is true", () => {
    render(<StreakCard isLoading />);

    const status = screen.getByRole("status", { name: "Loading streak" });
    expect(status).toBeInTheDocument();
    expect(status).toHaveAttribute("data-status", "loading");
    expect(screen.queryByText(/Day Streak/)).not.toBeInTheDocument();
  });

  it("renders 0-Day Streak with inactive status when streak is zero", () => {
    render(
      <StreakCard currentStreakDays={0} lastActivityDate={null} referenceDate={REFERENCE_TODAY} />,
    );

    expect(screen.getByText("0-Day Streak")).toBeInTheDocument();
    const badge = screen.getByTitle("Log a transaction today to start your daily streak.");
    expect(badge).toHaveAttribute("data-status", "inactive");
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Start today:/);
  });

  it("clamps negative streak counts cleanly to 0-Day Streak", () => {
    render(
      <StreakCard currentStreakDays={-3} lastActivityDate={null} referenceDate={REFERENCE_TODAY} />,
    );

    expect(screen.getByText("0-Day Streak")).toBeInTheDocument();
  });

  it("renders 1-Day Streak and logged-today status when activity was logged today", () => {
    render(
      <StreakCard
        currentStreakDays={1}
        lastActivityDate="2026-11-29"
        referenceDate={REFERENCE_TODAY}
      />,
    );

    expect(screen.getByText("1-Day Streak")).toBeInTheDocument();
    const badge = screen.getByTitle("Today's activity is logged. Your streak is safe!");
    expect(badge).toHaveAttribute("data-status", "logged");
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Logged today:/);
  });

  it("renders multi-day streak with logged-today status", () => {
    render(
      <StreakCard
        currentStreakDays={5}
        lastActivityDate="2026-11-29"
        referenceDate={REFERENCE_TODAY}
      />,
    );

    expect(screen.getByText("5-Day Streak")).toBeInTheDocument();
    const badge = screen.getByTitle("Today's activity is logged. Your streak is safe!");
    expect(badge).toHaveAttribute("data-status", "logged");
  });

  it("renders pending status when last activity was yesterday", () => {
    render(
      <StreakCard
        currentStreakDays={5}
        lastActivityDate="2026-11-28"
        referenceDate={REFERENCE_TODAY}
      />,
    );

    expect(screen.getByText("5-Day Streak")).toBeInTheDocument();
    const badge = screen.getByTitle("Log a transaction today to keep your streak going!");
    expect(badge).toHaveAttribute("data-status", "pending");
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Pending today:/);
  });

  it("renders pending restart status when last activity is older than yesterday", () => {
    render(
      <StreakCard
        currentStreakDays={4}
        lastActivityDate="2026-11-25"
        referenceDate={REFERENCE_TODAY}
      />,
    );

    expect(screen.getByText("4-Day Streak")).toBeInTheDocument();
    const badge = screen.getByTitle("Log a transaction today to restart your streak!");
    expect(badge).toHaveAttribute("data-status", "pending");
    expect(screen.getByRole("tooltip")).toHaveTextContent(/restart your streak/i);
  });
});
