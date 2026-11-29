from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import CategoryType


def _normalize_optional_description(value: object) -> object:
    if isinstance(value, str):
        stripped = value.strip()
        return stripped if stripped else None
    return value


class TransactionCategorySummary(BaseModel):
    """Compact category metadata embedded in transaction responses."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    type: CategoryType


class TransactionCreateRequest(BaseModel):
    """Payload for manually recording an income or expense transaction."""

    category_id: int = Field(..., gt=0)
    amount: Decimal = Field(..., gt=Decimal("0"), max_digits=12, decimal_places=2)
    transaction_date: date
    description: str | None = Field(default=None, max_length=255)

    @field_validator("description", mode="before")
    @classmethod
    def normalize_description(cls, value: object) -> object:
        return _normalize_optional_description(value)


class TransactionUpdateRequest(BaseModel):
    """Payload for partially updating an existing transaction."""

    category_id: int | None = Field(default=None, gt=0)
    amount: Decimal | None = Field(default=None, gt=Decimal("0"), max_digits=12, decimal_places=2)
    transaction_date: date | None = None
    description: str | None = Field(default=None, max_length=255)

    @field_validator("description", mode="before")
    @classmethod
    def normalize_description(cls, value: object) -> object:
        return _normalize_optional_description(value)

    @model_validator(mode="after")
    def reject_null_required_fields(self) -> "TransactionUpdateRequest":
        for field_name in ("category_id", "amount", "transaction_date"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        return self


class TransactionResponse(BaseModel):
    """Public representation of a user transaction."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    category_id: int
    category: TransactionCategorySummary
    amount: Decimal
    transaction_date: date
    description: str | None
    imported_from_csv: bool
    external_reference_id: str | None
    created_at: datetime
    updated_at: datetime
