from datetime import UTC, date, datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, contains_eager, joinedload

from app.models.enums import CategoryType
from app.models.finance import Category, Transaction
from app.models.user import User
from app.schemas.transaction import TransactionCreateRequest, TransactionUpdateRequest
from app.services.gamification_service import (
    evaluate_user_challenges,
    record_daily_activity,
    resolve_activity_date,
)


class CategoryNotFoundError(Exception):
    """Raised when a category does not exist or is not accessible to the user."""


class InactiveCategoryError(Exception):
    """Raised when attempting to assign a transaction to an inactive category."""


class TransactionNotFoundError(Exception):
    """Raised when a transaction does not exist or does not belong to the user."""


class InvalidDateRangeError(Exception):
    """Raised when start_date is later than end_date."""


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _get_accessible_active_category(db: Session, *, category_id: int, user_id: int) -> Category:
    stmt = select(Category).where(
        Category.id == category_id,
        or_(Category.user_id.is_(None), Category.user_id == user_id),
    )
    category = db.scalar(stmt)
    if category is None:
        raise CategoryNotFoundError("Category not found.")
    if not category.is_active:
        raise InactiveCategoryError("Selected category is inactive.")
    return category


def _get_user_transaction(db: Session, *, transaction_id: int, user_id: int) -> Transaction:
    stmt = (
        select(Transaction)
        .options(joinedload(Transaction.category))
        .where(Transaction.id == transaction_id, Transaction.user_id == user_id)
    )
    transaction = db.scalar(stmt)
    if transaction is None:
        raise TransactionNotFoundError("Transaction not found.")
    return transaction


def create_transaction(
    db: Session,
    user: User,
    payload: TransactionCreateRequest,
    *,
    tz_name: str | None = None,
) -> Transaction:
    """Create a manual transaction for the user and update their daily activity streak."""
    activity_date = resolve_activity_date(tz_name=tz_name)
    _get_accessible_active_category(db, category_id=payload.category_id, user_id=user.id)

    transaction = Transaction(
        user_id=user.id,
        category_id=payload.category_id,
        amount=payload.amount,
        transaction_date=payload.transaction_date,
        description=payload.description,
    )
    db.add(transaction)
    record_daily_activity(db, user, activity_date=activity_date)
    db.commit()

    return _get_user_transaction(db, transaction_id=transaction.id, user_id=user.id)


def list_transactions(
    db: Session,
    *,
    user_id: int,
    category_id: int | None = None,
    category_type: CategoryType | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    search: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[Transaction]:
    """List transactions belonging to a user with optional filtering and pagination."""
    if start_date is not None and end_date is not None and start_date > end_date:
        raise InvalidDateRangeError("start_date cannot be after end_date.")

    stmt = (
        select(Transaction)
        .join(Transaction.category)
        .options(contains_eager(Transaction.category))
        .where(Transaction.user_id == user_id)
    )

    if category_id is not None:
        stmt = stmt.where(Transaction.category_id == category_id)
    if category_type is not None:
        stmt = stmt.where(Category.type == category_type)
    if start_date is not None:
        stmt = stmt.where(Transaction.transaction_date >= start_date)
    if end_date is not None:
        stmt = stmt.where(Transaction.transaction_date <= end_date)
    if search is not None and search.strip():
        pattern = f"%{_escape_like(search.strip())}%"
        stmt = stmt.where(
            or_(
                Transaction.description.ilike(pattern, escape="\\"),
                Category.name.ilike(pattern, escape="\\"),
            )
        )

    stmt = (
        stmt.order_by(
            Transaction.transaction_date.desc(),
            Transaction.created_at.desc(),
            Transaction.id.desc(),
        )
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(stmt).unique().all())


def get_transaction(db: Session, *, user_id: int, transaction_id: int) -> Transaction:
    """Retrieve a single transaction owned by the user."""
    return _get_user_transaction(db, transaction_id=transaction_id, user_id=user_id)


def update_transaction(
    db: Session,
    user: User,
    transaction_id: int,
    payload: TransactionUpdateRequest,
    *,
    tz_name: str | None = None,
) -> Transaction:
    """Update fields on an existing user transaction and record daily activity."""
    activity_date = resolve_activity_date(tz_name=tz_name)
    transaction = _get_user_transaction(db, transaction_id=transaction_id, user_id=user.id)

    if not payload.model_fields_set:
        return transaction

    if "category_id" in payload.model_fields_set and payload.category_id is not None:
        if payload.category_id != transaction.category_id:
            _get_accessible_active_category(
                db,
                category_id=payload.category_id,
                user_id=user.id,
            )
        transaction.category_id = payload.category_id

    if "amount" in payload.model_fields_set and payload.amount is not None:
        transaction.amount = payload.amount

    if "transaction_date" in payload.model_fields_set and payload.transaction_date is not None:
        transaction.transaction_date = payload.transaction_date

    if "description" in payload.model_fields_set:
        transaction.description = payload.description

    transaction.updated_at = datetime.now(UTC)
    db.flush()
    record_daily_activity(db, user, activity_date=activity_date)
    db.commit()

    return _get_user_transaction(db, transaction_id=transaction.id, user_id=user.id)


def delete_transaction(db: Session, *, user_id: int, transaction_id: int) -> None:
    """Delete a transaction owned by the user and re-evaluate active/past challenges."""
    transaction = _get_user_transaction(db, transaction_id=transaction_id, user_id=user_id)
    db.delete(transaction)
    db.flush()
    user = db.get(User, user_id)
    if user is not None:
        evaluate_user_challenges(db, user)
    db.commit()
