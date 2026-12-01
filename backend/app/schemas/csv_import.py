from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.models.enums import CategoryType
from app.schemas.transaction import TransactionResponse

DuplicateReason = Literal["existing_import", "existing_transaction", "duplicate_in_file"]


def _normalize_optional_str(value: object) -> object:
    if isinstance(value, str):
        stripped = value.strip()
        return stripped if stripped else None
    return value


class CsvImportPreviewRow(BaseModel):
    """Single parsed Revolut RON row returned in the CSV import preview."""

    row_number: int = Field(..., ge=1)
    revolut_type: str
    transaction_date: date | None
    type: CategoryType | None
    amount: Decimal | None
    fee: Decimal = Decimal("0.00")
    currency: str
    description: str | None
    suggested_category_id: int | None
    suggested_category_name: str | None
    external_reference_id: str | None
    is_duplicate: bool = False
    duplicate_reason: DuplicateReason | None = None
    errors: list[str] = Field(default_factory=list)


class CsvImportPreviewResponse(BaseModel):
    """Summary and row-level preview produced from an uploaded Revolut CSV."""

    filename: str
    source_format: Literal["revolut"] = "revolut"
    currency: Literal["RON"] = "RON"
    total_rows_read: int
    valid_count: int
    duplicate_count: int
    error_count: int
    skipped_non_ron_count: int
    skipped_non_completed_count: int
    rows: list[CsvImportPreviewRow]


class CsvImportConfirmRow(BaseModel):
    """User-reviewed row submitted for atomic persistence."""

    category_id: int = Field(..., gt=0)
    amount: Decimal = Field(..., gt=Decimal("0"), max_digits=12, decimal_places=2)
    transaction_date: date
    description: str | None = Field(default=None, max_length=255)
    external_reference_id: str | None = Field(default=None, max_length=255)
    allow_duplicate: bool = False

    @field_validator("description", "external_reference_id", mode="before")
    @classmethod
    def normalize_optional_fields(cls, value: object) -> object:
        return _normalize_optional_str(value)


class CsvImportConfirmRequest(BaseModel):
    """Payload to persist reviewed CSV transactions."""

    rows: list[CsvImportConfirmRow] = Field(..., min_length=1, max_length=2000)


class CsvImportConfirmResponse(BaseModel):
    """Result summary after confirming a CSV import batch."""

    imported_count: int
    skipped_duplicate_count: int
    transactions: list[TransactionResponse]
