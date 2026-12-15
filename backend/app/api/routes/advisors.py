from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_active_user, require_roles
from app.core.database import get_db
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.advisor import (
    AdvisorApplicationResponse,
    AdvisorMarketplaceResponse,
    AdvisorProfileUpdateRequest,
    AdvisorReviewCreateRequest,
    AdvisorReviewItem,
    AdvisorReviewReplyRequest,
    MockPlanPurchaseRequest,
    MockPlanPurchaseResponse,
    ModeratorAdvisorDashboardResponse,
    StudentEnrollmentsResponse,
)
from app.services.advisor_service import (
    AdvisorConflictError,
    AdvisorForbiddenError,
    AdvisorNotFoundError,
    get_moderator_dashboard,
    get_my_advisor_application,
    get_student_enrollments,
    list_marketplace_advisors,
    purchase_saving_plan_mock,
    reply_to_advisor_review,
    submit_advisor_application,
    submit_advisor_review,
    upsert_moderator_profile,
)

router = APIRouter(prefix="/advisors", tags=["advisors"])


@router.get("", response_model=AdvisorMarketplaceResponse, status_code=status.HTTP_200_OK)
def list_advisors_endpoint(
    search: str | None = Query(default=None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> AdvisorMarketplaceResponse:
    """List verified, publicly listed financial advisors, recent reviews, and user enrollments."""
    return list_marketplace_advisors(db, current_user, search=search)


@router.get(
    "/application",
    response_model=AdvisorApplicationResponse | None,
    status_code=status.HTTP_200_OK,
)
def get_my_advisor_application_endpoint(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> AdvisorApplicationResponse | None:
    """Return the authenticated user's advisor application status and attachments."""
    return get_my_advisor_application(db, current_user)


@router.post(
    "/application",
    response_model=AdvisorApplicationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def submit_advisor_application_endpoint(
    accreditation_details: str = Form(...),
    specialization: str | None = Form(default=None),
    experience_years: int | None = Form(default=None),
    attachments: list[UploadFile] = File(default=[]),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> AdvisorApplicationResponse:
    """Submit a user's application (with optional file attachments) to become an advisor."""
    parsed_files: list[tuple[str, str, bytes]] = []
    for upload in attachments:
        data = await upload.read()
        parsed_files.append(
            (
                upload.filename or "attachment",
                upload.content_type or "application/octet-stream",
                data,
            )
        )
    try:
        return submit_advisor_application(
            db,
            current_user,
            accreditation_details=accreditation_details,
            specialization=specialization,
            experience_years=experience_years,
            files=parsed_files,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except AdvisorForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except AdvisorConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get(
    "/my-plans",
    response_model=StudentEnrollmentsResponse,
    status_code=status.HTTP_200_OK,
)
def get_my_plan_enrollments_endpoint(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> StudentEnrollmentsResponse:
    """Return the authenticated user's currently active advisor plan and enrollment history."""
    return get_student_enrollments(db, current_user)


@router.get(
    "/me",
    response_model=ModeratorAdvisorDashboardResponse,
    status_code=status.HTTP_200_OK,
)
def get_my_advisor_dashboard_endpoint(
    current_user: User = Depends(require_roles(UserRole.MODERATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ModeratorAdvisorDashboardResponse:
    """Return the authenticated moderator's public advisor profile, plan, and student feedback."""
    return get_moderator_dashboard(db, current_user)


@router.put(
    "/me",
    response_model=ModeratorAdvisorDashboardResponse,
    status_code=status.HTTP_200_OK,
)
def update_my_advisor_profile_endpoint(
    payload: AdvisorProfileUpdateRequest,
    current_user: User = Depends(require_roles(UserRole.MODERATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ModeratorAdvisorDashboardResponse:
    """Create or update the authenticated moderator's public advisor profile and saving plan."""
    try:
        return upsert_moderator_profile(db, current_user, payload)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


@router.post(
    "/{advisor_id}/purchase",
    response_model=MockPlanPurchaseResponse,
    status_code=status.HTTP_201_CREATED,
)
def purchase_saving_plan_endpoint(
    advisor_id: int,
    payload: MockPlanPurchaseRequest | None = None,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> MockPlanPurchaseResponse:
    """Execute a mocked payment checkout for an advisor's personalized saving plan."""
    request_payload = payload or MockPlanPurchaseRequest()
    try:
        return purchase_saving_plan_mock(db, current_user, advisor_id, request_payload)
    except AdvisorNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AdvisorConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/{advisor_id}/reviews",
    response_model=AdvisorReviewItem,
    status_code=status.HTTP_200_OK,
)
def submit_advisor_review_endpoint(
    advisor_id: int,
    payload: AdvisorReviewCreateRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> AdvisorReviewItem:
    """Submit or update a client-only student review for a purchased saving plan."""
    try:
        return submit_advisor_review(db, current_user, advisor_id, payload)
    except AdvisorForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.post(
    "/reviews/{consultation_id}/reply",
    response_model=AdvisorReviewItem,
    status_code=status.HTTP_200_OK,
)
def reply_to_review_endpoint(
    consultation_id: int,
    payload: AdvisorReviewReplyRequest,
    current_user: User = Depends(require_roles(UserRole.MODERATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdvisorReviewItem:
    """Allow an advisor to reply to a student review on their saving plan."""
    try:
        return reply_to_advisor_review(db, current_user, consultation_id, payload)
    except AdvisorNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AdvisorForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
