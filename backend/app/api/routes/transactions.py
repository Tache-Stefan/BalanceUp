from datetime import date

from fastapi import (
    APIRouter,
    Depends,
    File,
    Header,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_active_user
from app.core.database import get_db
from app.models.enums import CategoryType
from app.models.finance import Transaction
from app.models.user import User
from app.schemas.csv_import import (
    CsvImportConfirmRequest,
    CsvImportConfirmResponse,
    CsvImportPreviewResponse,
)
from app.schemas.transaction import (
    TransactionCreateRequest,
    TransactionResponse,
    TransactionUpdateRequest,
)
from app.services.csv_import_service import (
    MAX_CSV_FILE_SIZE_BYTES,
    InvalidCsvFileError,
    confirm_csv_import,
    preview_revolut_csv,
)
from app.services.gamification_service import InvalidTimezoneError
from app.services.transaction_service import (
    CategoryNotFoundError,
    InactiveCategoryError,
    InvalidDateRangeError,
    TransactionNotFoundError,
    create_transaction,
    delete_transaction,
    get_transaction,
    list_transactions,
    update_transaction,
)

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.post("", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED)
def create_transaction_endpoint(
    payload: TransactionCreateRequest,
    x_timezone: str | None = Header(default=None, alias="X-Timezone"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Transaction:
    """Create a manual transaction and update the user's daily activity streak."""
    try:
        return create_transaction(db, current_user, payload, tz_name=x_timezone)
    except InvalidTimezoneError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    except CategoryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except InactiveCategoryError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("", response_model=list[TransactionResponse], status_code=status.HTTP_200_OK)
def list_transactions_endpoint(
    category_id: int | None = Query(default=None, gt=0),
    type: CategoryType | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    search: str | None = Query(default=None, max_length=255),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> list[Transaction]:
    """List transactions owned by the current user with optional filters."""
    try:
        return list_transactions(
            db,
            user_id=current_user.id,
            category_id=category_id,
            category_type=type,
            start_date=start_date,
            end_date=end_date,
            search=search,
            limit=limit,
            offset=offset,
        )
    except InvalidDateRangeError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


@router.post(
    "/import/preview",
    response_model=CsvImportPreviewResponse,
    status_code=status.HTTP_200_OK,
)
async def preview_csv_import_endpoint(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> CsvImportPreviewResponse:
    """Parse an uploaded Revolut CSV export, filter to completed RON rows, and flag duplicates."""
    filename = file.filename or "statement.csv"
    if filename and not filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only .csv files are supported.",
        )

    raw_bytes = await file.read(MAX_CSV_FILE_SIZE_BYTES + 1)
    try:
        return preview_revolut_csv(
            db,
            user_id=current_user.id,
            raw_bytes=raw_bytes,
            filename=filename,
        )
    except InvalidCsvFileError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post(
    "/import/confirm",
    response_model=CsvImportConfirmResponse,
    status_code=status.HTTP_201_CREATED,
)
def confirm_csv_import_endpoint(
    payload: CsvImportConfirmRequest,
    x_timezone: str | None = Header(default=None, alias="X-Timezone"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> CsvImportConfirmResponse:
    """Persist reviewed CSV transactions atomically and update the user's daily streak."""
    try:
        transactions, skipped_duplicate_count = confirm_csv_import(
            db,
            current_user,
            payload,
            tz_name=x_timezone,
        )
    except InvalidTimezoneError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    except CategoryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except InactiveCategoryError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return CsvImportConfirmResponse(
        imported_count=len(transactions),
        skipped_duplicate_count=skipped_duplicate_count,
        transactions=[TransactionResponse.model_validate(tx) for tx in transactions],
    )


@router.get(
    "/{transaction_id}",
    response_model=TransactionResponse,
    status_code=status.HTTP_200_OK,
)
def get_transaction_endpoint(
    transaction_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Transaction:
    """Retrieve a single transaction owned by the current user."""
    try:
        return get_transaction(db, user_id=current_user.id, transaction_id=transaction_id)
    except TransactionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.patch(
    "/{transaction_id}",
    response_model=TransactionResponse,
    status_code=status.HTTP_200_OK,
)
def update_transaction_endpoint(
    transaction_id: int,
    payload: TransactionUpdateRequest,
    x_timezone: str | None = Header(default=None, alias="X-Timezone"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Transaction:
    """Partially update an existing transaction owned by the current user."""
    try:
        return update_transaction(
            db,
            current_user,
            transaction_id,
            payload,
            tz_name=x_timezone,
        )
    except InvalidTimezoneError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    except (TransactionNotFoundError, CategoryNotFoundError) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except InactiveCategoryError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.delete("/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction_endpoint(
    transaction_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Response:
    """Delete a transaction owned by the current user."""
    try:
        delete_transaction(db, user_id=current_user.id, transaction_id=transaction_id)
    except TransactionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
