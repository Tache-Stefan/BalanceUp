from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import BadgeCriteria, ChallengeStatus, PointsReason

ChallengeFilterTag = Literal["weekly", "monthly", "budgeting"]
ManagedChallengeStatus = Literal["active", "upcoming", "completed"]


class ChallengeCreateRequest(BaseModel):
    """Payload for a moderator to create a spending challenge."""

    title: str = Field(..., min_length=3, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    category_id: int | None = Field(default=None, gt=0)
    max_amount: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0.00"),
        max_digits=12,
        decimal_places=2,
    )
    duration_days: int = Field(..., ge=1, le=365)
    available_from: date
    available_until: date
    points_reward: int = Field(default=20, ge=1, le=10000)
    is_active: bool = True

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Title must be at least 3 characters long.")
        return cleaned

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_date_range(self) -> "ChallengeCreateRequest":
        if self.available_until < self.available_from:
            raise ValueError("available_until must be on or after available_from.")
        return self


class ChallengeUpdateRequest(BaseModel):
    """Payload for a moderator to update an existing spending challenge."""

    title: str | None = Field(default=None, min_length=3, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    category_id: int | None = Field(default=None, gt=0)
    max_amount: Decimal | None = Field(
        default=None,
        ge=Decimal("0.00"),
        max_digits=12,
        decimal_places=2,
    )
    duration_days: int | None = Field(default=None, ge=1, le=365)
    available_from: date | None = None
    available_until: date | None = None
    points_reward: int | None = Field(default=None, ge=1, le=10000)
    is_active: bool | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Title must be at least 3 characters long.")
        return cleaned

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_date_range(self) -> "ChallengeUpdateRequest":
        if (
            self.available_from is not None
            and self.available_until is not None
            and self.available_until < self.available_from
        ):
            raise ValueError("available_until must be on or after available_from.")
        return self


class ChallengeParticipantPreviewResponse(BaseModel):
    """Compact participant preview used for avatar stacks in the moderator table."""

    user_id: int
    display_name: str


class ChallengeParticipantDetailResponse(BaseModel):
    """Detailed student participation row for the moderator challenge detail modal."""

    id: int
    user_id: int
    display_name: str
    email: str
    status: ChallengeStatus
    started_at: datetime
    ends_at: datetime
    finished_at: datetime | None
    elapsed_days: int
    remaining_days: int
    spent_amount: Decimal
    progress_percentage: float


class ManagedChallengeItemResponse(BaseModel):
    """Moderator management representation of a challenge with participation analytics."""

    id: int
    created_by: int
    title: str
    description: str | None
    category_id: int | None
    category_name: str | None
    max_amount: Decimal
    duration_days: int
    available_from: date
    available_until: date
    points_reward: int
    is_active: bool
    filter_tag: ChallengeFilterTag
    status: ManagedChallengeStatus
    participants_count: int
    on_track_count: int
    completed_count: int
    failed_count: int
    participant_previews: list[ChallengeParticipantPreviewResponse]
    created_at: datetime


class ManagedChallengeDetailResponse(ManagedChallengeItemResponse):
    """Full moderator view of a single challenge including individual student progress."""

    participants: list[ChallengeParticipantDetailResponse]


class ModeratorChallengesSummaryResponse(BaseModel):
    """KPI summary cards and tab counts for the moderator Challenges Management dashboard."""

    active_challenges_count: int
    total_participants_count: int
    new_participants_this_week: int
    completion_rate: int
    all_count: int
    active_count: int
    upcoming_count: int
    completed_count: int


class ModeratorChallengesOverviewResponse(BaseModel):
    """Aggregated response powering the moderator Challenges Management view."""

    summary: ModeratorChallengesSummaryResponse
    challenges: list[ManagedChallengeItemResponse]


class ChallengeItemResponse(BaseModel):
    """Catalog representation of an available challenge."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    created_by: int
    title: str
    description: str | None
    category_id: int | None
    category_name: str | None
    max_amount: Decimal
    duration_days: int
    available_from: date
    available_until: date
    points_reward: int
    is_active: bool
    filter_tag: ChallengeFilterTag
    is_joined: bool = False
    user_challenge_status: ChallengeStatus | None = None
    created_at: datetime


class UserChallengeResponse(BaseModel):
    """Active or past user challenge participation with live spending & day progress."""

    id: int
    user_id: int
    challenge_id: int
    title: str
    description: str | None
    category_id: int | None
    category_name: str | None
    max_amount: Decimal
    duration_days: int
    points_reward: int
    filter_tag: ChallengeFilterTag
    started_at: datetime
    ends_at: datetime
    status: ChallengeStatus
    finished_at: datetime | None
    elapsed_days: int
    remaining_days: int
    spent_amount: Decimal
    progress_percentage: float


class BadgeProgressResponse(BaseModel):
    """Badge definition enriched with the current user's unlock status and progress."""

    id: int
    name: str
    description: str | None
    icon: str | None
    criteria_type: BadgeCriteria
    criteria_value: int
    current_value: int
    progress_percentage: float
    is_unlocked: bool
    awarded_at: datetime | None


class PointsLedgerEntryResponse(BaseModel):
    """Single immutable points ledger entry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    points_delta: int
    reason: PointsReason
    period_month: date | None
    user_challenge_id: int | None
    reversal_of_id: int | None
    note: str | None
    created_at: datetime


class PointsHistoryResponse(BaseModel):
    """Total points balance and chronological points ledger history."""

    total_points: int
    entries: list[PointsLedgerEntryResponse]


class MonthlyRoutineStatusResponse(BaseModel):
    """Current month's standing for the recurring +50 pts Monthly Budget Champion routine."""

    current_month: date
    previous_month: date
    has_defined_budgets: bool
    defined_budgets_count: int
    has_transactions_this_month: bool
    is_within_budget: bool
    total_budget_limit: Decimal
    total_budget_spent: Decimal
    overall_budget_percentage: float
    reward_points: int = 50
    previous_month_awarded: bool


class NextBadgeMilestoneResponse(BaseModel):
    """Progress summary toward the next points-based badge milestone."""

    badge_id: int | None
    badge_name: str | None
    target_points: int
    current_points: int
    points_to_go: int
    progress_percentage: float
    track_max_points: int = 600


class GamificationOverviewResponse(BaseModel):
    """Aggregated payload powering the /challenges page."""

    total_points: int
    current_streak_days: int
    last_activity_date: date | None
    completed_challenges_count: int
    next_badge_milestone: NextBadgeMilestoneResponse
    active_challenges: list[UserChallengeResponse]
    past_challenges: list[UserChallengeResponse]
    monthly_routine: MonthlyRoutineStatusResponse
    explore_challenges: list[ChallengeItemResponse]
    badges: list[BadgeProgressResponse]


class MonthlyEvaluationResult(BaseModel):
    """Summary returned by a MonthlyEvaluationCron run."""

    period_month: date
    users_evaluated: int
    users_awarded: int
    users_already_awarded: int
    users_ineligible: int
    challenges_settled: int
    badges_awarded: int
