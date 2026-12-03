from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import GoalStatus


def _normalize_goal_name(value: object) -> object:
    if isinstance(value, str):
        return value.strip()
    return value


class SavingsGoalCreateRequest(BaseModel):
    """Payload for creating a personal savings goal."""

    name: str = Field(..., min_length=1, max_length=120)
    target_amount: Decimal = Field(..., gt=Decimal("0"), max_digits=12, decimal_places=2)
    saved_amount: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0"),
        max_digits=12,
        decimal_places=2,
    )
    deadline: date | None = None

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        return _normalize_goal_name(value)


class SavingsGoalUpdateRequest(BaseModel):
    """Payload for partially updating an existing savings goal."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    target_amount: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=12, decimal_places=2
    )
    saved_amount: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=12, decimal_places=2
    )
    deadline: date | None = None
    status: GoalStatus | None = None

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        return _normalize_goal_name(value)

    @model_validator(mode="after")
    def reject_null_required_fields(self) -> "SavingsGoalUpdateRequest":
        for field_name in ("name", "target_amount", "saved_amount", "status"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        return self


class SavingsGoalContributeRequest(BaseModel):
    """Payload for adding a contribution toward a savings goal."""

    amount: Decimal = Field(..., gt=Decimal("0"), max_digits=12, decimal_places=2)


class SavingsGoalResponse(BaseModel):
    """Public representation of a savings goal with computed progress metrics."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    name: str
    target_amount: Decimal
    saved_amount: Decimal
    remaining_amount: Decimal
    progress_percentage: float
    deadline: date | None
    status: GoalStatus
    created_at: datetime
    updated_at: datetime
