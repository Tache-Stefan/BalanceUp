export type ChallengeFilterTag = "weekly" | "monthly" | "budgeting";
export type ManagedChallengeStatus = "active" | "upcoming" | "completed";
export type ChallengeStatus = "active" | "completed" | "failed";
export type BadgeCriteria = "points" | "streak_days" | "challenges_completed";
export type PointsReason =
  "monthly_budget" | "challenge_completed" | "reversal" | "admin_adjustment";

export interface ChallengeCreatePayload {
  title: string;
  description?: string | null;
  category_id?: number | null;
  max_amount: string;
  duration_days: number;
  available_from: string;
  available_until: string;
  points_reward: number;
  is_active?: boolean;
}

export interface ChallengeUpdatePayload {
  title?: string;
  description?: string | null;
  category_id?: number | null;
  max_amount?: string;
  duration_days?: number;
  available_from?: string;
  available_until?: string;
  points_reward?: number;
  is_active?: boolean;
}

export interface ChallengeParticipantPreview {
  user_id: number;
  display_name: string;
}

export interface ChallengeParticipantDetail {
  id: number;
  user_id: number;
  display_name: string;
  email: string;
  status: ChallengeStatus;
  started_at: string;
  ends_at: string;
  finished_at: string | null;
  elapsed_days: number;
  remaining_days: number;
  spent_amount: string;
  progress_percentage: number;
}

export interface ManagedChallengeItem {
  id: number;
  created_by: number;
  title: string;
  description: string | null;
  category_id: number | null;
  category_name: string | null;
  max_amount: string;
  duration_days: number;
  available_from: string;
  available_until: string;
  points_reward: number;
  is_active: boolean;
  filter_tag: ChallengeFilterTag;
  status: ManagedChallengeStatus;
  participants_count: number;
  on_track_count: number;
  completed_count: number;
  failed_count: number;
  participant_previews: ChallengeParticipantPreview[];
  created_at: string;
}

export interface ManagedChallengeDetail extends ManagedChallengeItem {
  participants: ChallengeParticipantDetail[];
}

export interface ModeratorChallengesSummary {
  active_challenges_count: number;
  total_participants_count: number;
  new_participants_this_week: number;
  completion_rate: number;
  all_count: number;
  active_count: number;
  upcoming_count: number;
  completed_count: number;
}

export interface ModeratorChallengesOverview {
  summary: ModeratorChallengesSummary;
  challenges: ManagedChallengeItem[];
}

export interface ChallengeItem {
  id: number;
  created_by: number;
  title: string;
  description: string | null;
  category_id: number | null;
  category_name: string | null;
  max_amount: string;
  duration_days: number;
  available_from: string;
  available_until: string;
  points_reward: number;
  is_active: boolean;
  filter_tag: ChallengeFilterTag;
  is_joined: boolean;
  user_challenge_status: ChallengeStatus | null;
  created_at: string;
}

export interface UserChallengeItem {
  id: number;
  user_id: number;
  challenge_id: number;
  title: string;
  description: string | null;
  category_id: number | null;
  category_name: string | null;
  max_amount: string;
  duration_days: number;
  points_reward: number;
  filter_tag: ChallengeFilterTag;
  started_at: string;
  ends_at: string;
  status: ChallengeStatus;
  finished_at: string | null;
  elapsed_days: number;
  remaining_days: number;
  spent_amount: string;
  progress_percentage: number;
}

export interface BadgeProgressItem {
  id: number;
  name: string;
  description: string | null;
  icon: string | null;
  criteria_type: BadgeCriteria;
  criteria_value: number;
  current_value: number;
  progress_percentage: number;
  is_unlocked: boolean;
  awarded_at: string | null;
}

export interface PointsLedgerEntry {
  id: number;
  user_id: number;
  points_delta: number;
  reason: PointsReason;
  period_month: string | null;
  user_challenge_id: number | null;
  reversal_of_id: number | null;
  note: string | null;
  created_at: string;
}

export interface PointsHistoryResponse {
  total_points: number;
  entries: PointsLedgerEntry[];
}

export interface MonthlyRoutineStatus {
  current_month: string;
  previous_month: string;
  has_defined_budgets: boolean;
  defined_budgets_count: number;
  has_transactions_this_month: boolean;
  is_within_budget: boolean;
  total_budget_limit: string;
  total_budget_spent: string;
  overall_budget_percentage: number;
  reward_points: number;
  previous_month_awarded: boolean;
}

export interface NextBadgeMilestone {
  badge_id: number | null;
  badge_name: string | null;
  target_points: number;
  current_points: number;
  points_to_go: number;
  progress_percentage: number;
  track_max_points: number;
}

export interface GamificationOverview {
  total_points: number;
  current_streak_days: number;
  last_activity_date: string | null;
  completed_challenges_count: number;
  next_badge_milestone: NextBadgeMilestone;
  active_challenges: UserChallengeItem[];
  past_challenges: UserChallengeItem[];
  monthly_routine: MonthlyRoutineStatus;
  explore_challenges: ChallengeItem[];
  badges: BadgeProgressItem[];
}
