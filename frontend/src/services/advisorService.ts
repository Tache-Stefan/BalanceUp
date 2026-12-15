import type {
  AdvisorApplication,
  AdvisorApplicationSubmitPayload,
  AdvisorMarketplaceResponse,
  AdvisorProfileUpdatePayload,
  AdvisorReviewItem,
  AdvisorReviewPayload,
  MockPlanPurchaseResponse,
  ModeratorAdvisorDashboardResponse,
  StudentEnrollmentsResponse,
} from "../types/advisor";
import { apiRequest } from "./api";

export async function listAdvisors(search?: string): Promise<AdvisorMarketplaceResponse> {
  const params = new URLSearchParams();
  if (search && search.trim()) {
    params.set("search", search.trim());
  }
  const query = params.toString();
  return apiRequest<AdvisorMarketplaceResponse>(`/api/v1/advisors${query ? `?${query}` : ""}`, {
    method: "GET",
    auth: true,
  });
}

export async function getMyAdvisorApplication(): Promise<AdvisorApplication | null> {
  return apiRequest<AdvisorApplication | null>("/api/v1/advisors/application", {
    method: "GET",
    auth: true,
  });
}

export async function submitAdvisorApplication(
  payload: AdvisorApplicationSubmitPayload,
): Promise<AdvisorApplication> {
  const formData = new FormData();
  formData.append("accreditation_details", payload.accreditation_details);
  if (payload.specialization && payload.specialization.trim()) {
    formData.append("specialization", payload.specialization.trim());
  }
  if (payload.experience_years !== undefined && payload.experience_years !== null) {
    formData.append("experience_years", String(payload.experience_years));
  }
  for (const file of payload.attachments ?? []) {
    formData.append("attachments", file);
  }
  return apiRequest<AdvisorApplication>("/api/v1/advisors/application", {
    method: "POST",
    auth: true,
    body: formData,
  });
}

export async function getMyPlanEnrollments(): Promise<StudentEnrollmentsResponse> {
  return apiRequest<StudentEnrollmentsResponse>("/api/v1/advisors/my-plans", {
    method: "GET",
    auth: true,
  });
}

export async function getMyAdvisorDashboard(): Promise<ModeratorAdvisorDashboardResponse> {
  return apiRequest<ModeratorAdvisorDashboardResponse>("/api/v1/advisors/me", {
    method: "GET",
    auth: true,
  });
}

export async function updateMyAdvisorProfile(
  payload: AdvisorProfileUpdatePayload,
): Promise<ModeratorAdvisorDashboardResponse> {
  return apiRequest<ModeratorAdvisorDashboardResponse>("/api/v1/advisors/me", {
    method: "PUT",
    auth: true,
    body: payload,
  });
}

export async function purchaseSavingPlanMock(
  advisorId: number,
  message?: string,
): Promise<MockPlanPurchaseResponse> {
  return apiRequest<MockPlanPurchaseResponse>(`/api/v1/advisors/${advisorId}/purchase`, {
    method: "POST",
    auth: true,
    body: message ? { message } : {},
  });
}

export async function submitAdvisorReview(
  advisorId: number,
  payload: AdvisorReviewPayload,
): Promise<AdvisorReviewItem> {
  return apiRequest<AdvisorReviewItem>(`/api/v1/advisors/${advisorId}/reviews`, {
    method: "POST",
    auth: true,
    body: payload,
  });
}

export async function replyToAdvisorReview(
  consultationId: number,
  reply: string,
): Promise<AdvisorReviewItem> {
  return apiRequest<AdvisorReviewItem>(`/api/v1/advisors/reviews/${consultationId}/reply`, {
    method: "POST",
    auth: true,
    body: { reply },
  });
}
