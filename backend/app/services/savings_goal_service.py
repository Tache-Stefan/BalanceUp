from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import case, select
from sqlalchemy.orm import Session

from app.models.enums import GoalStatus
from app.models.finance import SavingsGoal
from app.schemas.savings_goal import (
    SavingsGoalContributeRequest,
    SavingsGoalCreateRequest,
    SavingsGoalResponse,
    SavingsGoalUpdateRequest,
)

MAX_GOAL_AMOUNT = Decimal("9999999999.99")


class SavingsGoalNotFoundError(Exception):
    """Raised when a savings goal does not exist or does not belong to the user."""


class InvalidSavingsGoalOperationError(Exception):
    """Raised when a requested operation on a savings goal is not allowed."""


def compute_goal_progress(saved_amount: Decimal, target_amount: Decimal) -> tuple[Decimal, float]:
    """Compute (remaining_amount, progress_percentage) capped cleanly at 0 remaining / 100%."""
    remaining = max(Decimal("0.00"), target_amount - saved_amount)
    if target_amount <= Decimal("0"):
        return remaining, 0.0
    percentage = min(100.0, round(float((saved_amount / target_amount) * Decimal("100")), 1))
    return remaining, percentage


def to_savings_goal_response(goal: SavingsGoal) -> SavingsGoalResponse:
    """Serialize a SavingsGoal ORM entity with computed progress fields."""
    remaining_amount, progress_percentage = compute_goal_progress(
        goal.saved_amount,
        goal.target_amount,
    )
    return SavingsGoalResponse(
        id=goal.id,
        user_id=goal.user_id,
        name=goal.name,
        target_amount=goal.target_amount,
        saved_amount=goal.saved_amount,
        remaining_amount=remaining_amount,
        progress_percentage=progress_percentage,
        deadline=goal.deadline,
        status=goal.status,
        created_at=goal.created_at,
        updated_at=goal.updated_at,
    )


def _get_user_goal(
    db: Session,
    *,
    user_id: int,
    goal_id: int,
    for_update: bool = False,
) -> SavingsGoal:
    stmt = select(SavingsGoal).where(
        SavingsGoal.id == goal_id,
        SavingsGoal.user_id == user_id,
    )
    if for_update:
        stmt = stmt.with_for_update()
    goal = db.scalar(stmt)
    if goal is None:
        raise SavingsGoalNotFoundError("Savings goal not found.")
    return goal


def list_savings_goals(
    db: Session,
    *,
    user_id: int,
    status: GoalStatus | None = None,
) -> list[SavingsGoalResponse]:
    """List savings goals belonging to the user ordered by status priority and deadline."""
    status_rank = case(
        (SavingsGoal.status == GoalStatus.ACTIVE, 0),
        (SavingsGoal.status == GoalStatus.ACHIEVED, 1),
        else_=2,
    )
    stmt = select(SavingsGoal).where(SavingsGoal.user_id == user_id)
    if status is not None:
        stmt = stmt.where(SavingsGoal.status == status)
    stmt = stmt.order_by(
        status_rank.asc(),
        SavingsGoal.deadline.asc().nulls_last(),
        SavingsGoal.created_at.desc(),
        SavingsGoal.id.desc(),
    )
    goals = list(db.scalars(stmt).all())
    return [to_savings_goal_response(goal) for goal in goals]


def create_savings_goal(
    db: Session,
    *,
    user_id: int,
    payload: SavingsGoalCreateRequest,
) -> SavingsGoalResponse:
    """Create a savings goal and mark it achieved immediately if saved_amount >= target_amount."""
    initial_status = (
        GoalStatus.ACHIEVED if payload.saved_amount >= payload.target_amount else GoalStatus.ACTIVE
    )
    goal = SavingsGoal(
        user_id=user_id,
        name=payload.name,
        target_amount=payload.target_amount,
        saved_amount=payload.saved_amount,
        deadline=payload.deadline,
        status=initial_status,
    )
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return to_savings_goal_response(goal)


def update_savings_goal(
    db: Session,
    *,
    user_id: int,
    goal_id: int,
    payload: SavingsGoalUpdateRequest,
) -> SavingsGoalResponse:
    """Partially update a savings goal and reconcile its achieved/active status."""
    goal = _get_user_goal(db, user_id=user_id, goal_id=goal_id, for_update=True)
    if not payload.model_fields_set:
        return to_savings_goal_response(goal)

    if "name" in payload.model_fields_set and payload.name is not None:
        goal.name = payload.name
    if "target_amount" in payload.model_fields_set and payload.target_amount is not None:
        goal.target_amount = payload.target_amount
    if "saved_amount" in payload.model_fields_set and payload.saved_amount is not None:
        goal.saved_amount = payload.saved_amount
    if "deadline" in payload.model_fields_set:
        goal.deadline = payload.deadline

    explicit_status = payload.status if "status" in payload.model_fields_set else None
    if explicit_status is not None:
        goal.status = explicit_status

    if goal.status != GoalStatus.CANCELLED:
        if goal.saved_amount >= goal.target_amount:
            goal.status = GoalStatus.ACHIEVED
        elif goal.status == GoalStatus.ACHIEVED and explicit_status != GoalStatus.ACHIEVED:
            goal.status = GoalStatus.ACTIVE

    goal.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(goal)
    return to_savings_goal_response(goal)


def contribute_to_savings_goal(
    db: Session,
    *,
    user_id: int,
    goal_id: int,
    payload: SavingsGoalContributeRequest,
) -> SavingsGoalResponse:
    """Add funds to a savings goal and auto-mark achieved when saved_amount >= target_amount."""
    goal = _get_user_goal(db, user_id=user_id, goal_id=goal_id, for_update=True)
    if goal.status == GoalStatus.CANCELLED:
        raise InvalidSavingsGoalOperationError("Cannot contribute to a cancelled savings goal.")

    updated_saved = goal.saved_amount + payload.amount
    if updated_saved > MAX_GOAL_AMOUNT:
        raise InvalidSavingsGoalOperationError("Saved amount exceeds the maximum supported value.")

    goal.saved_amount = updated_saved
    if goal.saved_amount >= goal.target_amount:
        goal.status = GoalStatus.ACHIEVED
    goal.updated_at = datetime.now(UTC)

    db.commit()
    db.refresh(goal)
    return to_savings_goal_response(goal)


def delete_savings_goal(db: Session, *, user_id: int, goal_id: int) -> None:
    """Delete a savings goal owned by the user."""
    goal = _get_user_goal(db, user_id=user_id, goal_id=goal_id)
    db.delete(goal)
    db.commit()
