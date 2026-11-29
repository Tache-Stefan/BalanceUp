from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_active_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.budget import (
    BudgetItemResponse,
    BudgetUpsertRequest,
    MonthlyBudgetsOverviewResponse,
)
from app.services.budget_service import (
    BudgetNotFoundError,
    CategoryNotFoundError,
    InactiveCategoryError,
    InvalidBudgetCategoryTypeError,
    InvalidMonthFormatError,
    delete_budget,
    list_monthly_budgets,
    parse_month_param,
    upsert_budget,
)

router = APIRouter(prefix="/budgets", tags=["budgets"])


@router.get("", response_model=MonthlyBudgetsOverviewResponse, status_code=status.HTTP_200_OK)
def get_monthly_budgets_endpoint(
    month: str | None = Query(default=None, description="Target month in YYYY-MM format."),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> MonthlyBudgetsOverviewResponse:
    """List the current user's category budgets and spending progress for a month."""
    try:
        parsed_month = parse_month_param(month)
    except InvalidMonthFormatError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    return list_monthly_budgets(db, user_id=current_user.id, month=parsed_month)


@router.put("", response_model=BudgetItemResponse, status_code=status.HTTP_200_OK)
def upsert_budget_endpoint(
    payload: BudgetUpsertRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> BudgetItemResponse:
    """Create or update a monthly spending limit for an expense category."""
    try:
        return upsert_budget(db, user_id=current_user.id, payload=payload)
    except CategoryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (InactiveCategoryError, InvalidBudgetCategoryTypeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.delete("/{budget_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_budget_endpoint(
    budget_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Response:
    """Delete a monthly budget owned by the current user."""
    try:
        delete_budget(db, user_id=current_user.id, budget_id=budget_id)
    except BudgetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
