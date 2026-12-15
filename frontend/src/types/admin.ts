import type { UserRole } from "./auth";

export type VerificationStatus = "pending" | "approved" | "rejected";
export type CategoryType = "expense" | "income";

export interface AdminPlatformStats {
  total_users: number;
  active_users: number;
  suspended_users: number;
  student_count: number;
  moderator_count: number;
  admin_count: number;
  pending_moderators_count: number;
  total_transactions: number;
  transactions_this_month: number;
  transactions_growth_pct: number;
  active_streaks_count: number;
  gamification_participation_pct: number;
}

export interface AdminAdvisorAttachmentSummary {
  id: number;
  filename: string;
  content_type: string;
  size_bytes: number;
  uploaded_at: string;
}

export interface AdminModeratorProfileSummary {
  verification_status: VerificationStatus;
  accreditation_details: string;
  specialization: string | null;
  experience_years: number | null;
  verified_at: string | null;
  attachments?: AdminAdvisorAttachmentSummary[];
}

export interface AdminUserItem {
  id: number;
  email: string;
  display_name: string;
  role: UserRole;
  is_active: boolean;
  current_streak_days: number;
  created_at: string;
  moderator_profile: AdminModeratorProfileSummary | null;
}

export interface AdminUserListResponse {
  items: AdminUserItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AdminUserUpdatePayload {
  role?: UserRole;
  is_active?: boolean;
}

export interface AdminCategoryItem {
  id: number;
  name: string;
  type: CategoryType;
  is_active: boolean;
  created_at: string;
}

export interface AdminBadgeRuleItem {
  id: number;
  name: string;
  description: string | null;
  criteria_type: "points" | "streak_days" | "challenges_completed";
  criteria_value: number;
  is_active: boolean;
}

export interface AdminGamificationRules {
  monthly_budget_reward_points: number;
  weekly_challenge_reward_points: number;
  bronze_points: number;
  silver_points: number;
  gold_points: number;
  badges: AdminBadgeRuleItem[];
}

export interface AdminGamificationRulesUpdatePayload {
  monthly_budget_reward_points: number;
  weekly_challenge_reward_points: number;
  bronze_points: number;
  silver_points: number;
  gold_points: number;
}
