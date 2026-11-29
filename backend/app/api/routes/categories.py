from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_active_user
from app.core.database import get_db
from app.models.enums import CategoryType
from app.models.finance import Category
from app.models.user import User
from app.schemas.category import CategoryResponse
from app.services.category_service import list_categories

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get("", response_model=list[CategoryResponse], status_code=status.HTTP_200_OK)
def get_categories(
    type: CategoryType | None = Query(default=None, description="Filter by category type."),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> list[Category]:
    """List active global and user-owned categories, optionally filtered by type."""
    return list_categories(db, user_id=current_user.id, category_type=type)
