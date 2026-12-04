from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_active_user, require_roles
from app.core.database import get_db
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.gamification import (
    BadgeProgressResponse,
    ChallengeCreateRequest,
    ChallengeFilterTag,
    ChallengeItemResponse,
    GamificationOverviewResponse,
    PointsHistoryResponse,
    UserChallengeResponse,
)
from app.services.gamification_service import (
    ChallengeAlreadyJoinedError,
    ChallengeCategoryNotFoundError,
    ChallengeNotFoundError,
    ChallengeUnavailableError,
    InvalidChallengeCategoryError,
    InvalidChallengeDataError,
    create_challenge,
    get_gamification_overview,
    get_points_history,
    join_challenge,
    list_available_challenges,
    list_user_badges,
    to_challenge_item_response,
    to_user_challenge_response,
)

router = APIRouter(tags=["gamification"])


@router.get(
    "/gamification/overview",
    response_model=GamificationOverviewResponse,
    status_code=status.HTTP_200_OK,
)
def get_gamification_overview_endpoint(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> GamificationOverviewResponse:
    """Return aggregated points, streak, active challenges, catalog, monthly routine, and badges."""
    return get_gamification_overview(db, current_user)


@router.get(
    "/challenges",
    response_model=list[ChallengeItemResponse],
    status_code=status.HTTP_200_OK,
)
def list_challenges_endpoint(
    filter_tag: ChallengeFilterTag | None = Query(
        default=None,
        alias="filter",
        description="Optional catalog filter: weekly, monthly, or budgeting.",
    ),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> list[ChallengeItemResponse]:
    """List currently available active challenges with optional category tag filtering."""
    return list_available_challenges(db, current_user, filter_tag=filter_tag)


@router.post(
    "/challenges",
    response_model=ChallengeItemResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_challenge_endpoint(
    payload: ChallengeCreateRequest,
    current_moderator: User = Depends(require_roles(UserRole.MODERATOR)),
    db: Session = Depends(get_db),
) -> ChallengeItemResponse:
    """Create a new spending challenge (moderator-only)."""
    try:
        challenge = create_challenge(db, current_moderator, payload)
    except ChallengeCategoryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (InvalidChallengeCategoryError, InvalidChallengeDataError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return to_challenge_item_response(challenge)


@router.post(
    "/challenges/{challenge_id}/join",
    response_model=UserChallengeResponse,
    status_code=status.HTTP_201_CREATED,
)
def join_challenge_endpoint(
    challenge_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> UserChallengeResponse:
    """Enroll the current user in an available spending challenge."""
    try:
        participation = join_challenge(db, current_user, challenge_id)
    except ChallengeNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ChallengeAlreadyJoinedError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ChallengeUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return to_user_challenge_response(db, participation)


@router.get(
    "/gamification/badges",
    response_model=list[BadgeProgressResponse],
    status_code=status.HTTP_200_OK,
)
def list_gamification_badges_endpoint(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> list[BadgeProgressResponse]:
    """Return all active badges with the current user's progress and unlock state."""
    badges = list_user_badges(db, current_user)
    db.commit()
    return badges


@router.get(
    "/gamification/points",
    response_model=PointsHistoryResponse,
    status_code=status.HTTP_200_OK,
)
def get_gamification_points_endpoint(
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> PointsHistoryResponse:
    """Return the current user's total points balance and immutable points ledger history."""
    return get_points_history(db, current_user, limit=limit, offset=offset)
