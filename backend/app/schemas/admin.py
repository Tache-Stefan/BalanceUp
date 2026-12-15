from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import BadgeCriteria, CategoryType, UserRole, VerificationStatus


class AdminPlatformStatsResponse(BaseModel):
    """Aggregated platform usage and engagement statistics (F8)."""

    total_users: int
    active_users: int
    suspended_users: int
    student_count: int
    moderator_count: int
    admin_count: int
    pending_moderators_count: int
    total_transactions: int
    transactions_this_month: int
    transactions_growth_pct: int
    active_streaks_count: int
    gamification_participation_pct: int


class AdminAdvisorAttachmentSummary(BaseModel):
    """Metadata for a supporting attachment uploaded with an advisor application."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    content_type: str
    size_bytes: int
    uploaded_at: datetime


class AdminModeratorProfileSummary(BaseModel):
    """Verification metadata for a user's moderator profile."""

    model_config = ConfigDict(from_attributes=True)

    verification_status: VerificationStatus
    accreditation_details: str
    specialization: str | None
    experience_years: int | None
    verified_at: datetime | None
    attachments: list[AdminAdvisorAttachmentSummary] = Field(default_factory=list)


class AdminUserItemResponse(BaseModel):
    """User account row displayed in the Admin User Management table."""

    id: int
    email: str
    display_name: str
    role: UserRole
    is_active: bool
    current_streak_days: int
    created_at: datetime
    moderator_profile: AdminModeratorProfileSummary | None = None


class AdminUserListResponse(BaseModel):
    """Paginated list of platform user accounts."""

    items: list[AdminUserItemResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class AdminUserUpdateRequest(BaseModel):
    """Admin request to change a user's role or active status."""

    role: UserRole | None = None
    is_active: bool | None = None


class AdminModeratorVerificationRequest(BaseModel):
    """Admin decision on a moderator accreditation request."""

    decision: Literal["approved", "rejected"]


class AdminCategoryCreateRequest(BaseModel):
    """Admin request to create a global transaction category (F7)."""

    name: str = Field(..., min_length=2, max_length=80)
    type: CategoryType = CategoryType.EXPENSE

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value


class AdminCategoryUpdateRequest(BaseModel):
    """Admin request to rename or toggle active state of a global category."""

    name: str | None = Field(default=None, min_length=2, max_length=80)
    is_active: bool | None = None

    @field_validator("name", mode="before")
    @classmethod
    def strip_optional_name(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value


class AdminCategoryResponse(BaseModel):
    """Global category representation for admin management."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    type: CategoryType
    is_active: bool
    created_at: datetime


class AdminBadgeRuleItem(BaseModel):
    """Badge definition returned inside gamification rules."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    criteria_type: BadgeCriteria
    criteria_value: int
    is_active: bool


class AdminGamificationRulesResponse(BaseModel):
    """Configurable gamification reward points and milestone tier thresholds (F17)."""

    monthly_budget_reward_points: int
    weekly_challenge_reward_points: int
    bronze_points: int
    silver_points: int
    gold_points: int
    badges: list[AdminBadgeRuleItem]


class AdminGamificationRulesUpdateRequest(BaseModel):
    """Admin update payload for gamification rewards and point milestone tiers."""

    monthly_budget_reward_points: int = Field(..., ge=5, le=1000)
    weekly_challenge_reward_points: int = Field(..., ge=5, le=1000)
    bronze_points: int = Field(..., ge=10, le=10000)
    silver_points: int = Field(..., ge=20, le=20000)
    gold_points: int = Field(..., ge=30, le=50000)

    @model_validator(mode="after")
    def validate_tier_order(self) -> "AdminGamificationRulesUpdateRequest":
        if not (self.bronze_points < self.silver_points < self.gold_points):
            raise ValueError(
                "Milestone tiers must be strictly increasing (Bronze < Silver < Gold)."
            )
        return self
