from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import ConsultationStatus, PaymentStatus, VerificationStatus

PlanDurationUnit = Literal["days", "months"]


class AdvisorApplicationAttachmentResponse(BaseModel):
    """Metadata for a file attached to an advisor accreditation application."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    content_type: str
    size_bytes: int
    uploaded_at: datetime


class AdvisorApplicationResponse(BaseModel):
    """Authenticated user's submitted advisor application and verification state."""

    verification_status: VerificationStatus
    specialization: str | None = None
    experience_years: int | None = None
    accreditation_details: str
    verified_at: datetime | None = None
    created_at: datetime
    attachments: list[AdvisorApplicationAttachmentResponse] = Field(default_factory=list)


class AdvisorReviewItem(BaseModel):
    """Student review (and optional advisor reply) tied to a purchased saving plan."""

    id: int
    advisor_id: int
    advisor_name: str
    plan_title: str
    student_id: int
    student_name: str
    rating: float
    comment: str
    created_at: datetime
    advisor_reply: str | None = None
    advisor_replied_at: datetime | None = None


class AdvisorCatalogItem(BaseModel):
    """Public or moderator-facing advisor profile with saving plan and rating stats."""

    user_id: int
    display_name: str
    headline: str | None = None
    specialization: str | None = None
    experience_years: int | None = None
    bio: str | None = None
    education: str | None = None
    accreditation_details: str
    methodology: str | None = None
    plan_title: str
    plan_highlights: list[str]
    consultation_price: float
    currency: str = "RON"
    plan_duration_value: int = 30
    plan_duration_unit: PlanDurationUnit = "days"
    consultation_duration_min: int | None = None
    availability_notes: str | None = None
    verification_status: VerificationStatus
    is_verified: bool
    is_listed: bool
    average_rating: float | None = None
    reviews_count: int = 0
    completion_rate: int = 100
    active_mentees_count: int = 0
    completed_plans_count: int = 0
    is_client: bool = False
    is_active_client: bool = False
    active_enrollment_ends_at: datetime | None = None
    has_reviewed: bool = False
    advisor_contact: str | None = None
    reviews: list[AdvisorReviewItem] = Field(default_factory=list)


class EnrollmentPaymentSummary(BaseModel):
    """Payment metadata attached to a student plan enrollment."""

    payment_id: int
    provider: str
    provider_payment_id: str | None = None
    amount: float
    currency: str
    status: PaymentStatus
    paid_at: datetime | None = None


class StudentPlanEnrollmentItem(BaseModel):
    """Snapshot of a student's active or historical saving plan enrollment."""

    consultation_id: int
    advisor_id: int
    advisor_name: str
    advisor_headline: str | None = None
    advisor_specialization: str | None = None
    advisor_contact: str | None = None
    plan_title: str
    plan_highlights: list[str] = Field(default_factory=list)
    price: float
    currency: str = "RON"
    duration_value: int = 30
    duration_unit: PlanDurationUnit = "days"
    status: ConsultationStatus
    is_active: bool = False
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime
    user_message: str | None = None
    has_reviewed: bool = False
    review_rating: float | None = None
    review_comment: str | None = None
    advisor_reply: str | None = None
    payment: EnrollmentPaymentSummary | None = None


class StudentEnrollmentsResponse(BaseModel):
    """Authenticated user's currently active advisor plan and historical enrollments."""

    active_enrollment: StudentPlanEnrollmentItem | None = None
    history: list[StudentPlanEnrollmentItem] = Field(default_factory=list)


class AdvisorMarketplaceResponse(BaseModel):
    """Student marketplace response containing listed advisors, reviews, and user enrollments."""

    advisors: list[AdvisorCatalogItem]
    recent_reviews: list[AdvisorReviewItem]
    active_enrollment: StudentPlanEnrollmentItem | None = None
    enrollment_history: list[StudentPlanEnrollmentItem] = Field(default_factory=list)


class ModeratorAdvisorDashboardResponse(BaseModel):
    """Moderator workspace response for managing public listing, plan, and student feedback."""

    has_profile: bool
    profile: AdvisorCatalogItem


class AdvisorProfileUpdateRequest(BaseModel):
    """Payload for creating or updating a moderator's public advisor profile and saving plan."""

    bio: str = Field(..., min_length=10, max_length=2000)
    plan_title: str = Field(..., min_length=3, max_length=160)
    consultation_price: Decimal = Field(..., gt=0, le=50000)
    plan_duration_value: int | None = Field(default=None, ge=1, le=1825)
    plan_duration_unit: PlanDurationUnit | None = None
    plan_highlights: list[str] = Field(default_factory=list, max_length=8)
    is_listed: bool = True
    headline: str | None = Field(default=None, max_length=160)
    specialization: str | None = Field(default=None, max_length=150)
    experience_years: int | None = Field(default=None, ge=0, le=60)
    education: str | None = Field(default=None, max_length=1000)
    accreditation_details: str | None = Field(default=None, max_length=1000)
    methodology: str | None = Field(default=None, max_length=1000)

    @field_validator(
        "bio",
        "plan_title",
        "headline",
        "specialization",
        "education",
        "accreditation_details",
        "methodology",
        mode="before",
    )
    @classmethod
    def strip_text_fields(cls, value: object) -> object:
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned or None
        return value

    @field_validator("plan_highlights", mode="before")
    @classmethod
    def clean_highlights(cls, value: object) -> object:
        if isinstance(value, list):
            cleaned: list[str] = []
            for item in value:
                if isinstance(item, str):
                    stripped = item.strip()
                    if stripped:
                        cleaned.append(stripped[:240])
            return cleaned
        return value

    @model_validator(mode="after")
    def validate_duration_range(self) -> "AdvisorProfileUpdateRequest":
        if (
            self.plan_duration_unit == "months"
            and self.plan_duration_value is not None
            and self.plan_duration_value > 60
        ):
            raise ValueError("Month-based plan duration cannot exceed 60 months.")
        return self


class MockPlanPurchaseRequest(BaseModel):
    """Optional note when a student purchases an advisor's saving plan via mocked checkout."""

    message: str | None = Field(default=None, max_length=1000)

    @field_validator("message", mode="before")
    @classmethod
    def strip_message(cls, value: object) -> object:
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned or None
        return value


class MockPlanPurchaseResponse(BaseModel):
    """Response confirming a mocked saving plan checkout and unlocked advisor contact."""

    consultation_id: int
    payment_id: int
    advisor_id: int
    plan_title: str
    amount: float
    currency: str
    duration_value: int
    duration_unit: PlanDurationUnit
    starts_at: datetime
    ends_at: datetime
    provider: str
    payment_status: PaymentStatus
    consultation_status: ConsultationStatus
    advisor_contact: str
    message: str


class AdvisorReviewCreateRequest(BaseModel):
    """Client-only review submission for a purchased saving plan."""

    rating: Decimal = Field(..., ge=Decimal("1.0"), le=Decimal("5.0"))
    comment: str = Field(..., min_length=5, max_length=1000)

    @field_validator("comment", mode="before")
    @classmethod
    def strip_comment(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value


class AdvisorReviewReplyRequest(BaseModel):
    """Moderator reply to a student's review."""

    reply: str = Field(..., min_length=2, max_length=1000)

    @field_validator("reply", mode="before")
    @classmethod
    def strip_reply(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value
