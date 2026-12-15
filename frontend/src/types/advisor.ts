export type VerificationStatus = "pending" | "approved" | "rejected";
export type PlanDurationUnit = "days" | "months";
export type ConsultationStatus =
  "pending" | "awaiting_payment" | "confirmed" | "completed" | "rejected" | "cancelled";
export type PaymentStatus = "pending" | "succeeded" | "failed" | "refunded";

export interface AdvisorApplicationAttachment {
  id: number;
  filename: string;
  content_type: string;
  size_bytes: number;
  uploaded_at: string;
}

export interface AdvisorApplication {
  verification_status: VerificationStatus;
  specialization: string | null;
  experience_years: number | null;
  accreditation_details: string;
  verified_at: string | null;
  created_at: string;
  attachments: AdvisorApplicationAttachment[];
}

export interface AdvisorApplicationSubmitPayload {
  accreditation_details: string;
  specialization?: string;
  experience_years?: number | null;
  attachments?: File[];
}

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
  plan_duration_value?: number;
  plan_duration_unit?: PlanDurationUnit;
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
  is_active_client?: boolean;
  active_enrollment_ends_at?: string | null;
  has_reviewed: boolean;
  advisor_contact: string | null;
  reviews: AdvisorReviewItem[];
}

export interface EnrollmentPaymentSummary {
  payment_id: number;
  provider: string;
  provider_payment_id: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paid_at: string | null;
}

export interface StudentPlanEnrollmentItem {
  consultation_id: number;
  advisor_id: number;
  advisor_name: string;
  advisor_headline: string | null;
  advisor_specialization: string | null;
  advisor_contact: string | null;
  plan_title: string;
  plan_highlights: string[];
  price: number;
  currency: string;
  duration_value: number;
  duration_unit: PlanDurationUnit;
  status: ConsultationStatus;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  completed_at: string | null;
  created_at: string;
  user_message: string | null;
  has_reviewed: boolean;
  review_rating: number | null;
  review_comment: string | null;
  advisor_reply: string | null;
  payment: EnrollmentPaymentSummary | null;
}

export interface StudentEnrollmentsResponse {
  active_enrollment: StudentPlanEnrollmentItem | null;
  history: StudentPlanEnrollmentItem[];
}

export interface AdvisorMarketplaceResponse {
  advisors: AdvisorCatalogItem[];
  recent_reviews: AdvisorReviewItem[];
  active_enrollment?: StudentPlanEnrollmentItem | null;
  enrollment_history?: StudentPlanEnrollmentItem[];
}

export interface ModeratorAdvisorDashboardResponse {
  has_profile: boolean;
  profile: AdvisorCatalogItem;
}

export interface AdvisorProfileUpdatePayload {
  bio: string;
  plan_title: string;
  consultation_price: number;
  plan_duration_value?: number;
  plan_duration_unit?: PlanDurationUnit;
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
  duration_value?: number;
  duration_unit?: PlanDurationUnit;
  starts_at?: string;
  ends_at?: string;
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
