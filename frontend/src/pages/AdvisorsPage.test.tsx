import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthContext, type AuthContextValue } from "../context/authContext";
import * as advisorService from "../services/advisorService";
import * as articleService from "../services/articleService";
import type {
  AdvisorCatalogItem,
  AdvisorMarketplaceResponse,
  AdvisorReviewItem,
  ModeratorAdvisorDashboardResponse,
  StudentPlanEnrollmentItem,
} from "../types/advisor";
import type { ArticleItem } from "../types/article";
import type { AuthUser } from "../types/auth";
import { AdvisorsPage } from "./AdvisorsPage";

vi.mock("../services/advisorService");
vi.mock("../services/articleService");

const SAMPLE_REVIEW: AdvisorReviewItem = {
  id: 101,
  advisor_id: 20,
  advisor_name: "Alex Popescu",
  plan_title: "3-Month Student Starter Plan",
  student_id: 5,
  student_name: "Andrei M.",
  rating: 5.0,
  comment: "The 3-Month Starter Plan helped me organize my rent and stop overspending on delivery.",
  created_at: "2026-12-01T10:00:00Z",
  advisor_reply: null,
  advisor_replied_at: null,
};

const SAMPLE_ADVISOR: AdvisorCatalogItem = {
  user_id: 20,
  display_name: "Alex Popescu",
  headline: "Certified Financial Planner & Budgeting Coach",
  specialization: "Student Budgeting & Cost Cutting",
  experience_years: 4,
  bio: "Specialized in guiding university students through their first years of financial independence.",
  education: "B.Sc. in Finance & Banking (ASE Bucharest), M.Sc. in Behavioral Economics.",
  accreditation_details: "Certified Financial Planner (CFP), European Financial Advisor (EFA).",
  methodology: "Zero-based budgeting systems and habit-tracking frameworks.",
  plan_title: "3-Month Student Starter Plan",
  plan_highlights: [
    "Personalized monthly budget architecture based on your income profile",
    "Weekly check-in checklist to keep impulse spending under control",
    "Complete action plan with habit trackers and milestone goals",
  ],
  consultation_price: 99,
  currency: "RON",
  plan_duration_value: 3,
  plan_duration_unit: "months",
  consultation_duration_min: 45,
  availability_notes: "Mon-Fri 16:00-20:00 EET",
  verification_status: "approved",
  is_verified: true,
  is_listed: true,
  average_rating: 4.9,
  reviews_count: 1,
  completion_rate: 98,
  active_mentees_count: 24,
  completed_plans_count: 18,
  is_client: false,
  is_active_client: false,
  active_enrollment_ends_at: null,
  has_reviewed: false,
  advisor_contact: null,
  reviews: [SAMPLE_REVIEW],
};

const SECOND_ADVISOR: AdvisorCatalogItem = {
  ...SAMPLE_ADVISOR,
  user_id: 21,
  display_name: "Elena Dumitru",
  specialization: "Emergency Fund & Saving Discipline",
  plan_title: "30-Day Emergency Buffer",
  consultation_price: 120,
  plan_duration_value: 30,
  plan_duration_unit: "days",
  reviews: [],
  reviews_count: 0,
};

const ACTIVE_ENROLLMENT: StudentPlanEnrollmentItem = {
  consultation_id: 300,
  advisor_id: 20,
  advisor_name: "Alex Popescu",
  advisor_headline: "Certified Financial Planner & Budgeting Coach",
  advisor_specialization: "Student Budgeting & Cost Cutting",
  advisor_contact: "alex@balanceup.app",
  plan_title: "3-Month Student Starter Plan",
  plan_highlights: SAMPLE_ADVISOR.plan_highlights,
  price: 99,
  currency: "RON",
  duration_value: 3,
  duration_unit: "months",
  status: "confirmed",
  is_active: true,
  starts_at: "2026-12-10T10:00:00Z",
  ends_at: "2027-03-10T10:00:00Z",
  completed_at: null,
  created_at: "2026-12-10T10:00:00Z",
  user_message: "Cut delivery spending.",
  has_reviewed: false,
  review_rating: null,
  review_comment: null,
  advisor_reply: null,
  payment: {
    payment_id: 400,
    provider: "mock_stripe",
    provider_payment_id: "mock_cs_123",
    amount: 99,
    currency: "RON",
    status: "succeeded",
    paid_at: "2026-12-10T10:00:00Z",
  },
};

const COMPLETED_HISTORY_ENROLLMENT: StudentPlanEnrollmentItem = {
  ...ACTIVE_ENROLLMENT,
  consultation_id: 250,
  advisor_id: 21,
  advisor_name: "Elena Dumitru",
  advisor_specialization: "Emergency Fund & Saving Discipline",
  advisor_contact: "elena@balanceup.app",
  plan_title: "30-Day Emergency Buffer",
  price: 120,
  duration_value: 30,
  duration_unit: "days",
  status: "completed",
  is_active: false,
  starts_at: "2026-10-01T10:00:00Z",
  ends_at: "2026-10-31T10:00:00Z",
  completed_at: "2026-10-31T10:00:00Z",
  created_at: "2026-10-01T10:00:00Z",
};

const MARKETPLACE_RESPONSE: AdvisorMarketplaceResponse = {
  advisors: [SAMPLE_ADVISOR],
  recent_reviews: [SAMPLE_REVIEW],
  active_enrollment: null,
  enrollment_history: [],
};

const MODERATOR_DASHBOARD_RESPONSE: ModeratorAdvisorDashboardResponse = {
  has_profile: true,
  profile: {
    ...SAMPLE_ADVISOR,
    advisor_contact: "alex@balanceup.app",
  },
};

function renderAdvisorsPage(role: AuthUser["role"] = "user") {
  const user: AuthUser = {
    id: role === "moderator" ? 20 : 1,
    email: `${role}@balanceup.app`,
    display_name: role === "moderator" ? "Alex Popescu" : "Maria",
    role,
    is_active: true,
    current_streak_days: 5,
    last_activity_date: "2026-12-06",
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
      <MemoryRouter initialEntries={["/advisors"]}>
        <AdvisorsPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("AdvisorsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(advisorService.listAdvisors).mockResolvedValue(MARKETPLACE_RESPONSE);
    vi.mocked(advisorService.getMyAdvisorApplication).mockResolvedValue(null);
    vi.mocked(advisorService.getMyAdvisorDashboard).mockResolvedValue(MODERATOR_DASHBOARD_RESPONSE);
    vi.mocked(articleService.listArticles).mockResolvedValue({
      items: [],
      published_count: 0,
      draft_count: 0,
    });
  });

  it("renders student marketplace, buys mock plan, and submits a review", async () => {
    vi.mocked(advisorService.purchaseSavingPlanMock).mockResolvedValue({
      consultation_id: 300,
      payment_id: 400,
      advisor_id: 20,
      plan_title: "3-Month Student Starter Plan",
      amount: 99,
      currency: "RON",
      provider: "mock_stripe",
      payment_status: "succeeded",
      consultation_status: "confirmed",
      advisor_contact: "alex@balanceup.app",
      message: "Mock payment confirmed!",
    });
    vi.mocked(advisorService.submitAdvisorReview).mockResolvedValue({
      ...SAMPLE_REVIEW,
      id: 300,
      student_id: 1,
      student_name: "Maria",
      rating: 5.0,
      comment: "Clear budget structure that helped immediately.",
    });

    renderAdvisorsPage("user");

    expect(await screen.findByText("Alex Popescu")).toBeInTheDocument();
    expect(screen.getByText("3-Month Student Starter Plan")).toBeInTheDocument();
    expect(screen.getByText("99 RON")).toBeInTheDocument();
    expect(screen.getByText("Recent Student Reviews")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /View Profile & Buy Plan/i }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Background & Education")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Write a Review/i })).toBeDisabled();

    // After purchase, refresh marketplace to show unlocked client state and active enrollment
    vi.mocked(advisorService.listAdvisors).mockResolvedValue({
      advisors: [
        {
          ...SAMPLE_ADVISOR,
          is_client: true,
          is_active_client: true,
          advisor_contact: "alex@balanceup.app",
        },
      ],
      recent_reviews: [SAMPLE_REVIEW],
      active_enrollment: ACTIVE_ENROLLMENT,
      enrollment_history: [],
    });

    fireEvent.click(screen.getByRole("button", { name: /Select Saving Plan \(99 RON/i }));

    fireEvent.change(screen.getByLabelText(/Your financial goal or note/i), {
      target: { value: "Cut delivery spending." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Activate Plan \(99 RON\)/i }));

    await waitFor(() => {
      expect(advisorService.purchaseSavingPlanMock).toHaveBeenCalledWith(
        20,
        "Cut delivery spending.",
      );
    });
    expect(await screen.findByText(/alex@balanceup\.app/i)).toBeInTheDocument();

    const writeReviewButton = screen.getByRole("button", { name: /^Write a Review$/i });
    expect(writeReviewButton).toBeEnabled();
    fireEvent.click(writeReviewButton);

    fireEvent.change(screen.getByLabelText("Your feedback"), {
      target: { value: "Clear budget structure that helped immediately." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Publish Review/i }));

    await waitFor(() => {
      expect(advisorService.submitAdvisorReview).toHaveBeenCalledWith(20, {
        rating: 5,
        comment: "Clear budget structure that helped immediately.",
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /Open in My Plan & History/i }));
    expect(await screen.findByText("Your Active Saving Plan")).toBeInTheDocument();
    expect(screen.getByText(/Cut delivery spending\./i)).toBeInTheDocument();
  });

  it("shows My Plan & History, blocks enrolling in a second advisor while active, and lists history", async () => {
    vi.mocked(advisorService.listAdvisors).mockResolvedValue({
      advisors: [
        {
          ...SAMPLE_ADVISOR,
          is_client: true,
          is_active_client: true,
          advisor_contact: "alex@balanceup.app",
        },
        SECOND_ADVISOR,
      ],
      recent_reviews: [SAMPLE_REVIEW],
      active_enrollment: ACTIVE_ENROLLMENT,
      enrollment_history: [COMPLETED_HISTORY_ENROLLMENT],
    });

    renderAdvisorsPage("user");

    expect(await screen.findByText("CURRENTLY ENROLLED")).toBeInTheDocument();

    // Open second advisor modal: purchasing is blocked by active plan
    const viewButtons = screen.getAllByRole("button", { name: /View Profile/i });
    fireEvent.click(viewButtons[viewButtons.length - 1]);
    expect(await screen.findByText(/You already have an active plan/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /View Current Active Plan/i }));

    expect(await screen.findByText("Your Active Saving Plan")).toBeInTheDocument();
    expect(screen.getByText("Plan History (1)")).toBeInTheDocument();
    expect(screen.getByText("30-Day Emergency Buffer")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("renders moderator workspace, edits profile, and replies to a review", async () => {
    vi.mocked(advisorService.updateMyAdvisorProfile).mockResolvedValue({
      has_profile: true,
      profile: {
        ...MODERATOR_DASHBOARD_RESPONSE.profile,
        plan_title: "Updated Starter Plan",
        consultation_price: 125,
      },
    });
    vi.mocked(advisorService.replyToAdvisorReview).mockResolvedValue({
      ...SAMPLE_REVIEW,
      advisor_reply: "Thank you Andrei! Glad it helped.",
      advisor_replied_at: "2026-12-06T12:00:00Z",
    });

    renderAdvisorsPage("moderator");

    expect(await screen.findByText("Your Public Listing & Active Plan")).toBeInTheDocument();
    expect(screen.getByText("Live & Accepting Students")).toBeInTheDocument();
    expect(screen.getByText("Active Mentees")).toBeInTheDocument();
    expect(screen.getByText("Completed Plans")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Edit Profile & Pricing/i }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Edit Advisor Profile & Plan")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Saving Plan Title"), {
      target: { value: "Updated Starter Plan" },
    });
    fireEvent.change(screen.getByLabelText("Plan Pricing"), {
      target: { value: "125" },
    });
    fireEvent.change(screen.getByLabelText("Plan Duration"), {
      target: { value: "45" },
    });
    fireEvent.change(screen.getByLabelText("Duration unit"), {
      target: { value: "days" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(advisorService.updateMyAdvisorProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          plan_title: "Updated Starter Plan",
          consultation_price: 125,
          plan_duration_value: 45,
          plan_duration_unit: "days",
          is_listed: true,
        }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /Reply to review/i }));
    fireEvent.change(screen.getByLabelText("Reply to Andrei M."), {
      target: { value: "Thank you Andrei! Glad it helped." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Post Reply/i }));

    await waitFor(() => {
      expect(advisorService.replyToAdvisorReview).toHaveBeenCalledWith(
        101,
        "Thank you Andrei! Glad it helped.",
      );
    });
  });

  it("allows a regular user to submit an advisor application with attachments", async () => {
    vi.mocked(advisorService.submitAdvisorApplication).mockResolvedValue({
      verification_status: "pending",
      specialization: "Student Budgeting",
      experience_years: 3,
      accreditation_details: "CFA Level I candidate with 3 years of budgeting workshops.",
      verified_at: null,
      created_at: "2026-12-15T10:00:00Z",
      attachments: [
        {
          id: 11,
          filename: "certificate.pdf",
          content_type: "application/pdf",
          size_bytes: 1200,
          uploaded_at: "2026-12-15T10:00:00Z",
        },
      ],
    });

    renderAdvisorsPage("user");

    const applyBtn = await screen.findByRole("button", { name: /Become an Advisor/i });
    fireEvent.click(applyBtn);

    fireEvent.change(screen.getByLabelText(/^Specialization$/i), {
      target: { value: "Student Budgeting" },
    });
    fireEvent.change(screen.getByLabelText(/Years of Experience/i), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByLabelText(/Accreditation, Qualifications/i), {
      target: { value: "CFA Level I candidate with 3 years of budgeting workshops." },
    });

    const file = new File(["%PDF-1.4"], "certificate.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/Supporting Attachments/i), {
      target: { files: [file] },
    });
    expect(screen.getByText(/certificate\.pdf/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Submit Application/i }));

    await waitFor(() => {
      expect(advisorService.submitAdvisorApplication).toHaveBeenCalledWith({
        accreditation_details: "CFA Level I candidate with 3 years of budgeting workshops.",
        specialization: "Student Budgeting",
        experience_years: 3,
        attachments: [file],
      });
    });

    expect(
      await screen.findByRole("button", { name: /Advisor Application Pending/i }),
    ).toBeInTheDocument();
  });

  it("loads and displays advisor published articles and opens reader modal in read-only mode", async () => {
    const advisorArticles: ArticleItem[] = [
      {
        id: 501,
        author_id: 20,
        author_name: "Alex Popescu",
        title: "Zero-Based Budgeting for Students",
        topic: "Budgeting",
        reading_time_minutes: 3,
        excerpt: "Give every leu a clear job before the semester starts.",
        content:
          "Give every leu a clear job before the semester starts.\n\nTrack fixed rent first.",
        status: "published",
        published_at: "2026-12-05T09:00:00Z",
        created_at: "2026-12-04T09:00:00Z",
        updated_at: "2026-12-05T09:00:00Z",
      },
      {
        id: 502,
        author_id: 20,
        author_name: "Alex Popescu",
        title: "Building a 1,000 RON Dorm Buffer",
        topic: "Saving",
        reading_time_minutes: 2,
        excerpt: "Automate small weekly transfers after each allowance.",
        content: "Automate small weekly transfers after each allowance.",
        status: "published",
        published_at: "2026-11-28T09:00:00Z",
        created_at: "2026-11-27T09:00:00Z",
        updated_at: "2026-11-28T09:00:00Z",
      },
    ];
    vi.mocked(articleService.listArticles).mockResolvedValue({
      items: advisorArticles,
      published_count: 2,
      draft_count: 0,
    });

    renderAdvisorsPage("user");

    expect(await screen.findByText("Alex Popescu")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /View Profile & Buy Plan/i }));

    await waitFor(() => {
      expect(articleService.listArticles).toHaveBeenCalledWith({
        author_id: 20,
        status: "published",
      });
    });

    expect(await screen.findByText("Zero-Based Budgeting for Students")).toBeInTheDocument();
    expect(screen.getByText("Building a 1,000 RON Dorm Buffer")).toBeInTheDocument();
    expect(screen.getByText("2 articles")).toBeInTheDocument();
    expect(
      screen.getByText("Give every leu a clear job before the semester starts."),
    ).toBeInTheDocument();

    // Clicking an article opens ArticleReaderModal in read-only mode
    fireEvent.click(screen.getByRole("button", { name: /Zero-Based Budgeting for Students/i }));

    expect(await screen.findByText("Track fixed rent first.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit Article/i })).not.toBeInTheDocument();

    // Closing the reader modal keeps the advisor profile modal open
    fireEvent.click(screen.getByRole("button", { name: /Close article/i }));
    expect(screen.queryByText("Track fixed rent first.")).not.toBeInTheDocument();
    expect(screen.getByText("Background & Education")).toBeInTheDocument();
  });
});
