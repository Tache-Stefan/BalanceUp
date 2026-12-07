from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import CategoryType


class CategoryCreateRequest(BaseModel):
    """Payload for creating a personal income or expense category."""

    name: str = Field(..., min_length=2, max_length=80)
    type: CategoryType

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value


class CategoryUpdateRequest(BaseModel):
    """Payload for renaming or toggling active state of a personal category."""

    name: str | None = Field(default=None, min_length=2, max_length=80)
    is_active: bool | None = None

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value


class CategoryResponse(BaseModel):
    """Public representation of an income or expense category."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int | None
    name: str
    type: CategoryType
    is_active: bool
    created_at: datetime
