export type VerificationStatus = "pending" | "approved" | "rejected";

export interface AdvisorReviewItem {
  id: number;
  advisor_id: number;
  advisor_name: string;
  plan_title: string;
  student_id: number;
  student_name: string;
  rating: number;
  comment: string;
  created_at: string;
  advisor_reply: string | null;
  advisor_replied_at: string | null;
}

export interface AdvisorCatalogItem {
  user_id: number;
  display_name: string;
  headline: string | null;
  specialization: string | null;
  experience_years: number | null;
  bio: string | null;
  education: string | null;
  accreditation_details: string;
  methodology: string | null;
  plan_title: string;
  plan_highlights: string[];
  consultation_price: number;
  currency: string;
  consultation_duration_min: number | null;
  availability_notes: string | null;
  verification_status: VerificationStatus;
  is_verified: boolean;
  is_listed: boolean;
  average_rating: number | null;
  reviews_count: number;
  completion_rate: number;
  active_mentees_count: number;
  completed_plans_count: number;
  is_client: boolean;
  has_reviewed: boolean;
  advisor_contact: string | null;
  reviews: AdvisorReviewItem[];
}

export interface AdvisorMarketplaceResponse {
  advisors: AdvisorCatalogItem[];
  recent_reviews: AdvisorReviewItem[];
}

export interface ModeratorAdvisorDashboardResponse {
  has_profile: boolean;
  profile: AdvisorCatalogItem;
}

export interface AdvisorProfileUpdatePayload {
  bio: string;
  plan_title: string;
  consultation_price: number;
  plan_highlights: string[];
  is_listed: boolean;
  headline?: string | null;
  specialization?: string | null;
  experience_years?: number | null;
  education?: string | null;
  accreditation_details?: string | null;
  methodology?: string | null;
}

export interface MockPlanPurchaseResponse {
  consultation_id: number;
  payment_id: number;
  advisor_id: number;
  plan_title: string;
  amount: number;
  currency: string;
  provider: string;
  payment_status: string;
  consultation_status: string;
  advisor_contact: string;
  message: string;
}

export interface AdvisorReviewPayload {
  rating: number;
  comment: string;
}
