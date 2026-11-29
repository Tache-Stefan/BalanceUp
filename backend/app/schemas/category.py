from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.enums import CategoryType


class CategoryResponse(BaseModel):
    """Public representation of an income or expense category."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int | None
    name: str
    type: CategoryType
    is_active: bool
    created_at: datetime
