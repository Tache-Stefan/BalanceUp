from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.enums import CategoryType
from app.models.finance import Category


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
