from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_active_user
from app.core.database import get_db
from app.models.enums import CategoryType
from app.models.finance import Category
from app.models.user import User
from app.schemas.category import CategoryCreateRequest, CategoryResponse, CategoryUpdateRequest
from app.services.category_service import (
    CategoryConflictError,
    CategoryInUseError,
    CategoryNotFoundError,
    GlobalCategoryModificationError,
    create_personal_category,
    delete_personal_category,
    list_categories,
    list_manageable_categories,
    update_personal_category,
)

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get("", response_model=list[CategoryResponse], status_code=status.HTTP_200_OK)
def get_categories(
    type: CategoryType | None = Query(default=None, description="Filter by category type."),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> list[Category]:
    """List active global and user-owned categories, optionally filtered by type."""
    return list_categories(db, user_id=current_user.id, category_type=type)


@router.get("/manage", response_model=list[CategoryResponse], status_code=status.HTTP_200_OK)
def get_manageable_categories(
    type: CategoryType | None = Query(default=None, description="Filter by category type."),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> list[Category]:
    """List active global categories and all personal categories (including inactive)."""
    return list_manageable_categories(db, user_id=current_user.id, category_type=type)


@router.post("", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
def create_category_endpoint(
    payload: CategoryCreateRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Category:
    """Create a personal income or expense category for the authenticated user."""
    try:
        return create_personal_category(db, user_id=current_user.id, payload=payload)
    except CategoryConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.patch("/{category_id}", response_model=CategoryResponse, status_code=status.HTTP_200_OK)
def update_category_endpoint(
    category_id: int,
    payload: CategoryUpdateRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Category:
    """Rename or toggle active state for a personal category owned by the user."""
    try:
        return update_personal_category(
            db,
            user_id=current_user.id,
            category_id=category_id,
            payload=payload,
        )
    except CategoryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except GlobalCategoryModificationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except CategoryConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category_endpoint(
    category_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Response:
    """Delete an unused personal category owned by the authenticated user."""
    try:
        delete_personal_category(db, user_id=current_user.id, category_id=category_id)
    except CategoryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except GlobalCategoryModificationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except CategoryInUseError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
