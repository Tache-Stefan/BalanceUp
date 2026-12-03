import type { DashboardOverviewResponse } from "../types/dashboard";
import { apiRequest } from "./api";

const DASHBOARD_PREFIX = "/api/v1/dashboard";

export function getDashboardOverview(month?: string): Promise<DashboardOverviewResponse> {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return apiRequest<DashboardOverviewResponse>(`${DASHBOARD_PREFIX}${query}`, {
    method: "GET",
    auth: true,
  });
}
