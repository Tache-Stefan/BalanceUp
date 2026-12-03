from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_active_user
from app.core.database import get_db
from app.models.enums import GoalStatus
from app.models.user import User
from app.schemas.savings_goal import (
    SavingsGoalContributeRequest,
    SavingsGoalCreateRequest,
    SavingsGoalResponse,
    SavingsGoalUpdateRequest,
)
from app.services.savings_goal_service import (
    InvalidSavingsGoalOperationError,
    SavingsGoalNotFoundError,
    contribute_to_savings_goal,
    create_savings_goal,
    delete_savings_goal,
    list_savings_goals,
    update_savings_goal,
)

router = APIRouter(prefix="/savings-goals", tags=["savings-goals"])


@router.get("", response_model=list[SavingsGoalResponse], status_code=status.HTTP_200_OK)
def list_savings_goals_endpoint(
    goal_status: GoalStatus | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> list[SavingsGoalResponse]:
    """List the current user's savings goals, optionally filtered by status."""
    return list_savings_goals(db, user_id=current_user.id, status=goal_status)


@router.post("", response_model=SavingsGoalResponse, status_code=status.HTTP_201_CREATED)
def create_savings_goal_endpoint(
    payload: SavingsGoalCreateRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> SavingsGoalResponse:
    """Create a new personal savings goal for the current user."""
    return create_savings_goal(db, user_id=current_user.id, payload=payload)


@router.patch("/{goal_id}", response_model=SavingsGoalResponse, status_code=status.HTTP_200_OK)
def update_savings_goal_endpoint(
    goal_id: int,
    payload: SavingsGoalUpdateRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> SavingsGoalResponse:
    """Partially update an existing savings goal owned by the current user."""
    try:
        return update_savings_goal(db, user_id=current_user.id, goal_id=goal_id, payload=payload)
    except SavingsGoalNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/{goal_id}/contribute",
    response_model=SavingsGoalResponse,
    status_code=status.HTTP_200_OK,
)
def contribute_savings_goal_endpoint(
    goal_id: int,
    payload: SavingsGoalContributeRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> SavingsGoalResponse:
    """Add a contribution to a savings goal and auto-mark achieved when the target is reached."""
    try:
        return contribute_to_savings_goal(
            db,
            user_id=current_user.id,
            goal_id=goal_id,
            payload=payload,
        )
    except SavingsGoalNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except InvalidSavingsGoalOperationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_savings_goal_endpoint(
    goal_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Response:
    """Delete a savings goal owned by the current user."""
    try:
        delete_savings_goal(db, user_id=current_user.id, goal_id=goal_id)
    except SavingsGoalNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
