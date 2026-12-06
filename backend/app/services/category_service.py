from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.enums import CategoryType
from app.models.finance import Category, MonthlyBudget, Transaction
from app.schemas.category import CategoryCreateRequest, CategoryUpdateRequest


class CategoryNotFoundError(Exception):
    """Raised when a personal category does not exist for the current user."""


class GlobalCategoryModificationError(Exception):
    """Raised when a user tries to modify a global platform category."""


class CategoryConflictError(Exception):
    """Raised when a category with the same name and type already exists."""


class CategoryInUseError(Exception):
    """Raised when a category cannot be deleted because transactions or budgets reference it."""


def list_categories(
    db: Session,
    *,
    user_id: int,
    category_type: CategoryType | None = None,
) -> list[Category]:
    """Return active global categories and personal categories owned by the user."""
    stmt = select(Category).where(
        Category.is_active.is_(True),
        or_(Category.user_id.is_(None), Category.user_id == user_id),
    )
    if category_type is not None:
        stmt = stmt.where(Category.type == category_type)

    stmt = stmt.order_by(
        Category.type.asc(),
        Category.user_id.is_not(None).asc(),
        func.lower(Category.name).asc(),
        Category.id.asc(),
    )
    return list(db.scalars(stmt).all())


def list_manageable_categories(
    db: Session,
    *,
    user_id: int,
    category_type: CategoryType | None = None,
) -> list[Category]:
    """Return active global categories and all personal categories (including inactive)."""
    stmt = select(Category).where(
        or_(
            Category.user_id == user_id,
            (Category.user_id.is_(None)) & (Category.is_active.is_(True)),
        )
    )
    if category_type is not None:
        stmt = stmt.where(Category.type == category_type)

    stmt = stmt.order_by(
        Category.type.asc(),
        Category.user_id.is_not(None).asc(),
        Category.is_active.desc(),
        func.lower(Category.name).asc(),
        Category.id.asc(),
    )
    return list(db.scalars(stmt).all())


def create_personal_category(
    db: Session,
    *,
    user_id: int,
    payload: CategoryCreateRequest,
) -> Category:
    """Create a new personal category owned by the user."""
    existing = db.scalar(
        select(Category.id).where(
            or_(Category.user_id.is_(None), Category.user_id == user_id),
            Category.type == payload.type,
            func.lower(Category.name) == payload.name.lower(),
        )
    )
    if existing is not None:
        raise CategoryConflictError(
            f"A {payload.type.value} category named '{payload.name}' already exists."
        )

    category = Category(
        user_id=user_id,
        name=payload.name,
        type=payload.type,
        is_active=True,
    )
    db.add(category)
    db.commit()
    db.refresh(category)
    return category


def update_personal_category(
    db: Session,
    *,
    user_id: int,
    category_id: int,
    payload: CategoryUpdateRequest,
) -> Category:
    """Rename or toggle active state of a personal category owned by the user."""
    category = db.scalar(select(Category).where(Category.id == category_id))
    if category is None:
        raise CategoryNotFoundError("Category not found.")
    if category.user_id is None:
        raise GlobalCategoryModificationError("Global categories cannot be modified.")
    if category.user_id != user_id:
        raise CategoryNotFoundError("Category not found.")

    if payload.name is not None and payload.name.lower() != category.name.lower():
        duplicate = db.scalar(
            select(Category.id).where(
                or_(Category.user_id.is_(None), Category.user_id == user_id),
                Category.type == category.type,
                func.lower(Category.name) == payload.name.lower(),
                Category.id != category.id,
            )
        )
        if duplicate is not None:
            raise CategoryConflictError(
                f"A {category.type.value} category named '{payload.name}' already exists."
            )
        category.name = payload.name

    if payload.is_active is not None:
        category.is_active = payload.is_active

    db.commit()
    db.refresh(category)
    return category


def delete_personal_category(
    db: Session,
    *,
    user_id: int,
    category_id: int,
) -> None:
    """Delete an unused personal category owned by the user."""
    category = db.scalar(select(Category).where(Category.id == category_id))
    if category is None:
        raise CategoryNotFoundError("Category not found.")
    if category.user_id is None:
        raise GlobalCategoryModificationError("Global categories cannot be deleted.")
    if category.user_id != user_id:
        raise CategoryNotFoundError("Category not found.")

    has_transactions = (
        db.scalar(select(Transaction.id).where(Transaction.category_id == category_id).limit(1))
        is not None
    )
    has_budgets = (
        db.scalar(select(MonthlyBudget.id).where(MonthlyBudget.category_id == category_id).limit(1))
        is not None
    )
    if has_transactions or has_budgets:
        raise CategoryInUseError(
            "This category cannot be deleted because it is used by existing transactions or "
            "budgets."
        )

    db.delete(category)
    db.commit()
