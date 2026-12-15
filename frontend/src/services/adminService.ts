import type {
  AdminCategoryItem,
  AdminGamificationRules,
  AdminGamificationRulesUpdatePayload,
  AdminPlatformStats,
  AdminUserItem,
  AdminUserListResponse,
  AdminUserUpdatePayload,
  CategoryType,
  VerificationStatus,
} from "../types/admin";
import type { UserRole } from "../types/auth";
import { getToken } from "../utils/tokenStorage";
import { API_BASE_URL, apiRequest } from "./api";

const ADMIN_PREFIX = "/api/v1/admin";

export interface ListAdminUsersParams {
  role?: UserRole;
  status?: "active" | "suspended";
  verification_status?: VerificationStatus;
  search?: string;
  page?: number;
  page_size?: number;
}

export function getAdminStats(): Promise<AdminPlatformStats> {
  return apiRequest<AdminPlatformStats>(`${ADMIN_PREFIX}/stats`, {
    method: "GET",
    auth: true,
  });
}

export function listAdminUsers(params: ListAdminUsersParams = {}): Promise<AdminUserListResponse> {
  const searchParams = new URLSearchParams();
  if (params.role) {
    searchParams.set("role", params.role);
  }
  if (params.status) {
    searchParams.set("status", params.status);
  }
  if (params.verification_status) {
    searchParams.set("verification_status", params.verification_status);
  }
  if (params.search && params.search.trim()) {
    searchParams.set("search", params.search.trim());
  }
  if (params.page) {
    searchParams.set("page", String(params.page));
  }
  if (params.page_size) {
    searchParams.set("page_size", String(params.page_size));
  }
  const query = searchParams.toString();
  return apiRequest<AdminUserListResponse>(`${ADMIN_PREFIX}/users${query ? `?${query}` : ""}`, {
    method: "GET",
    auth: true,
  });
}

export function updateAdminUser(
  userId: number,
  payload: AdminUserUpdatePayload,
): Promise<AdminUserItem> {
  return apiRequest<AdminUserItem>(`${ADMIN_PREFIX}/users/${userId}`, {
    method: "PATCH",
    auth: true,
    body: payload,
  });
}

export function reviewModeratorVerification(
  userId: number,
  decision: "approved" | "rejected",
): Promise<AdminUserItem> {
  return apiRequest<AdminUserItem>(`${ADMIN_PREFIX}/users/${userId}/moderator-verification`, {
    method: "POST",
    auth: true,
    body: { decision },
  });
}

export function listAdminCategories(type?: CategoryType): Promise<AdminCategoryItem[]> {
  const query = type ? `?type=${encodeURIComponent(type)}` : "";
  return apiRequest<AdminCategoryItem[]>(`${ADMIN_PREFIX}/categories${query}`, {
    method: "GET",
    auth: true,
  });
}

export function createAdminCategory(
  name: string,
  type: CategoryType = "expense",
): Promise<AdminCategoryItem> {
  return apiRequest<AdminCategoryItem>(`${ADMIN_PREFIX}/categories`, {
    method: "POST",
    auth: true,
    body: { name, type },
  });
}

export function updateAdminCategory(
  categoryId: number,
  payload: { name?: string; is_active?: boolean },
): Promise<AdminCategoryItem> {
  return apiRequest<AdminCategoryItem>(`${ADMIN_PREFIX}/categories/${categoryId}`, {
    method: "PATCH",
    auth: true,
    body: payload,
  });
}

export function deleteAdminCategory(categoryId: number): Promise<void> {
  return apiRequest<void>(`${ADMIN_PREFIX}/categories/${categoryId}`, {
    method: "DELETE",
    auth: true,
  });
}

export function getAdminGamificationRules(): Promise<AdminGamificationRules> {
  return apiRequest<AdminGamificationRules>(`${ADMIN_PREFIX}/gamification-rules`, {
    method: "GET",
    auth: true,
  });
}

export function updateAdminGamificationRules(
  payload: AdminGamificationRulesUpdatePayload,
): Promise<AdminGamificationRules> {
  return apiRequest<AdminGamificationRules>(`${ADMIN_PREFIX}/gamification-rules`, {
    method: "PUT",
    auth: true,
    body: payload,
  });
}

export async function downloadAuditLogCsv(): Promise<void> {
  const token = getToken();
  const response = await fetch(`${API_BASE_URL}${ADMIN_PREFIX}/audit-log.csv`, {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error("Could not export audit log.");
  }
  const csvBlob = await response.blob();
  const url = window.URL.createObjectURL(csvBlob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "balanceup-audit-log.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export async function downloadAdminAdvisorAttachment(
  userId: number,
  attachmentId: number,
  filename: string,
): Promise<void> {
  const token = getToken();
  const response = await fetch(
    `${API_BASE_URL}${ADMIN_PREFIX}/users/${userId}/advisor-attachments/${attachmentId}`,
    {
      method: "GET",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  );
  if (!response.ok) {
    throw new Error("Could not download attachment.");
  }
  const fileBlob = await response.blob();
  const url = window.URL.createObjectURL(fileBlob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
