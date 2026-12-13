import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getMyAdvisorDashboard,
  getMyPlanEnrollments,
  listAdvisors,
  purchaseSavingPlanMock,
  replyToAdvisorReview,
  submitAdvisorReview,
  updateMyAdvisorProfile,
} from "./advisorService";
import { apiRequest } from "./api";

vi.mock("./api", () => ({
  apiRequest: vi.fn(),
}));

describe("advisorService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiRequest).mockResolvedValue({} as never);
  });

  it("sends auth: true when listing advisors and loading moderator dashboard", async () => {
    await listAdvisors("Starter Plan");
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/advisors?search=Starter+Plan", {
      method: "GET",
      auth: true,
    });

    await getMyAdvisorDashboard();
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/advisors/me", {
      method: "GET",
      auth: true,
    });

    await getMyPlanEnrollments();
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/advisors/my-plans", {
      method: "GET",
      auth: true,
    });
  });

  it("sends auth: true and object bodies (not pre-stringified) for mutations", async () => {
    const profilePayload = {
      bio: "Experienced student budgeting coach.",
      plan_title: "3-Month Student Starter Plan",
      consultation_price: 99,
      plan_duration_value: 3,
      plan_duration_unit: "months" as const,
      plan_highlights: ["Custom budget"],
      is_listed: true,
    };

    await updateMyAdvisorProfile(profilePayload);
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/advisors/me", {
      method: "PUT",
      auth: true,
      body: profilePayload,
    });

    await purchaseSavingPlanMock(20);
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/advisors/20/purchase", {
      method: "POST",
      auth: true,
      body: {},
    });

    await submitAdvisorReview(20, { rating: 5, comment: "Great saving plan!" });
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/advisors/20/reviews", {
      method: "POST",
      auth: true,
      body: { rating: 5, comment: "Great saving plan!" },
    });

    await replyToAdvisorReview(101, "Thanks for the feedback!");
    expect(apiRequest).toHaveBeenCalledWith("/api/v1/advisors/reviews/101/reply", {
      method: "POST",
      auth: true,
      body: { reply: "Thanks for the feedback!" },
    });
  });
});
