from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

from app.models.enums import ConsultationStatus, PaymentStatus, VerificationStatus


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
    has_reviewed: bool = False
    advisor_contact: str | None = None
    reviews: list[AdvisorReviewItem] = Field(default_factory=list)


class AdvisorMarketplaceResponse(BaseModel):
    """Student marketplace response containing listed advisors and recent student reviews."""

    advisors: list[AdvisorCatalogItem]
    recent_reviews: list[AdvisorReviewItem]


class ModeratorAdvisorDashboardResponse(BaseModel):
    """Moderator workspace response for managing public listing, plan, and student feedback."""

    has_profile: bool
    profile: AdvisorCatalogItem


class AdvisorProfileUpdateRequest(BaseModel):
    """Payload for creating or updating a moderator's public advisor profile and saving plan."""

    bio: str = Field(..., min_length=10, max_length=2000)
    plan_title: str = Field(..., min_length=3, max_length=160)
    consultation_price: Decimal = Field(..., gt=0, le=50000)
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
