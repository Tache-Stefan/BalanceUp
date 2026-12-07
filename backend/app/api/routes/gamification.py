from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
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
    ChallengeUpdateRequest,
    GamificationOverviewResponse,
    ManagedChallengeDetailResponse,
    ManagedChallengeItemResponse,
    ManagedChallengeStatus,
    ModeratorChallengesOverviewResponse,
    PointsHistoryResponse,
    UserChallengeResponse,
)
from app.services.gamification_service import (
    ChallengeAlreadyJoinedError,
    ChallengeCategoryNotFoundError,
    ChallengeForbiddenError,
    ChallengeHasParticipantsError,
    ChallengeNotFoundError,
    ChallengeUnavailableError,
    InvalidChallengeCategoryError,
    InvalidChallengeDataError,
    create_challenge,
    delete_challenge,
    end_challenge_early,
    get_gamification_overview,
    get_managed_challenge_detail,
    get_moderator_challenges_overview,
    get_points_history,
    join_challenge,
    list_available_challenges,
    list_user_badges,
    to_challenge_item_response,
    to_user_challenge_response,
    update_challenge,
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


@router.get(
    "/challenges/manage",
    response_model=ModeratorChallengesOverviewResponse,
    status_code=status.HTTP_200_OK,
)
def get_moderator_challenges_overview_endpoint(
    challenge_status: ManagedChallengeStatus | None = Query(
        default=None,
        alias="status",
        description="Optional lifecycle filter: active, upcoming, or completed.",
    ),
    current_moderator: User = Depends(require_roles(UserRole.MODERATOR)),
    db: Session = Depends(get_db),
) -> ModeratorChallengesOverviewResponse:
    """Return KPI metrics and challenges created by the authenticated moderator."""
    return get_moderator_challenges_overview(
        db,
        current_moderator,
        status_filter=challenge_status,
    )


@router.get(
    "/challenges/{challenge_id}/manage",
    response_model=ManagedChallengeDetailResponse,
    status_code=status.HTTP_200_OK,
)
def get_managed_challenge_detail_endpoint(
    challenge_id: int,
    current_moderator: User = Depends(require_roles(UserRole.MODERATOR)),
    db: Session = Depends(get_db),
) -> ManagedChallengeDetailResponse:
    """Return full details and enrolled participant progress for a moderator's challenge."""
    try:
        return get_managed_challenge_detail(db, current_moderator, challenge_id)
    except ChallengeNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ChallengeForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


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


@router.patch(
    "/challenges/{challenge_id}",
    response_model=ManagedChallengeItemResponse,
    status_code=status.HTTP_200_OK,
)
def update_challenge_endpoint(
    challenge_id: int,
    payload: ChallengeUpdateRequest,
    current_moderator: User = Depends(require_roles(UserRole.MODERATOR)),
    db: Session = Depends(get_db),
) -> ManagedChallengeItemResponse:
    """Update a challenge created by the authenticated moderator."""
    try:
        return update_challenge(db, current_moderator, challenge_id, payload)
    except ChallengeNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ChallengeForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ChallengeCategoryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (InvalidChallengeCategoryError, InvalidChallengeDataError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post(
    "/challenges/{challenge_id}/end",
    response_model=ManagedChallengeItemResponse,
    status_code=status.HTTP_200_OK,
)
def end_challenge_early_endpoint(
    challenge_id: int,
    current_moderator: User = Depends(require_roles(UserRole.MODERATOR)),
    db: Session = Depends(get_db),
) -> ManagedChallengeItemResponse:
    """End a moderator's challenge early and settle active participants."""
    try:
        return end_challenge_early(db, current_moderator, challenge_id)
    except ChallengeNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ChallengeForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.delete(
    "/challenges/{challenge_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_challenge_endpoint(
    challenge_id: int,
    current_moderator: User = Depends(require_roles(UserRole.MODERATOR)),
    db: Session = Depends(get_db),
) -> Response:
    """Delete a moderator's challenge when no participants have joined yet."""
    try:
        delete_challenge(db, current_moderator, challenge_id)
    except ChallengeNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ChallengeForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ChallengeHasParticipantsError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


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
