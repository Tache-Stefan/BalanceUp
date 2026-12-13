import type {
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
