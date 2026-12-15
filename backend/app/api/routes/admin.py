from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import require_roles
from app.core.database import get_db
from app.models.enums import CategoryType, UserRole, VerificationStatus
from app.models.user import User
from app.schemas.admin import (
    AdminCategoryCreateRequest,
    AdminCategoryResponse,
    AdminCategoryUpdateRequest,
    AdminGamificationRulesResponse,
    AdminGamificationRulesUpdateRequest,
    AdminModeratorVerificationRequest,
    AdminPlatformStatsResponse,
    AdminUserItemResponse,
    AdminUserListResponse,
    AdminUserUpdateRequest,
)
from app.services.admin_service import (
    AdminConflictError,
    AdminOperationNotAllowedError,
    AdminResourceNotFoundError,
    build_audit_log_csv,
    create_global_category,
    delete_global_category,
    get_advisor_application_attachment,
    get_gamification_rules,
    get_platform_stats,
    list_global_categories,
    list_users,
    review_moderator_verification,
    update_gamification_rules,
    update_global_category,
    update_user_account,
)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/stats", response_model=AdminPlatformStatsResponse, status_code=status.HTTP_200_OK)
def get_admin_stats_endpoint(
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminPlatformStatsResponse:
    """Return aggregated platform statistics (admin only)."""
    return get_platform_stats(db)


@router.get("/users", response_model=AdminUserListResponse, status_code=status.HTTP_200_OK)
def list_admin_users_endpoint(
    role: UserRole | None = Query(default=None),
    account_status: str | None = Query(default=None, alias="status"),
    verification_status: VerificationStatus | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=6, ge=1, le=100),
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminUserListResponse:
    """List platform accounts with role/status filtering, search, and pagination."""
    return list_users(
        db,
        role=role,
        status_filter=account_status,
        verification_status=verification_status,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.patch(
    "/users/{user_id}",
    response_model=AdminUserItemResponse,
    status_code=status.HTTP_200_OK,
)
def update_admin_user_endpoint(
    user_id: int,
    payload: AdminUserUpdateRequest,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminUserItemResponse:
    """Update a user's role or active status."""
    try:
        return update_user_account(db, current_admin, user_id, payload)
    except AdminResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AdminOperationNotAllowedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post(
    "/users/{user_id}/moderator-verification",
    response_model=AdminUserItemResponse,
    status_code=status.HTTP_200_OK,
)
def review_moderator_verification_endpoint(
    user_id: int,
    payload: AdminModeratorVerificationRequest,
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminUserItemResponse:
    """Approve or reject a specialist's moderator accreditation request."""
    try:
        return review_moderator_verification(db, current_admin, user_id, payload.decision)
    except AdminResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get(
    "/users/{user_id}/advisor-attachments/{attachment_id}",
    status_code=status.HTTP_200_OK,
)
def download_advisor_attachment_endpoint(
    user_id: int,
    attachment_id: int,
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    """Download a supporting document uploaded with an advisor application (admin only)."""
    try:
        attachment = get_advisor_application_attachment(db, user_id, attachment_id)
    except AdminResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    safe_filename = attachment.filename.replace('"', "").replace("\r", "").replace("\n", "")
    return Response(
        content=attachment.file_data,
        media_type=attachment.content_type,
        headers={"Content-Disposition": f'attachment; filename="{safe_filename}"'},
    )


@router.get(
    "/categories",
    response_model=list[AdminCategoryResponse],
    status_code=status.HTTP_200_OK,
)
def list_admin_categories_endpoint(
    category_type: CategoryType | None = Query(default=None, alias="type"),
    include_inactive: bool = Query(default=True),
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[AdminCategoryResponse]:
    """List global transaction categories."""
    return list_global_categories(
        db,
        category_type=category_type,
        include_inactive=include_inactive,
    )


@router.post(
    "/categories",
    response_model=AdminCategoryResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_admin_category_endpoint(
    payload: AdminCategoryCreateRequest,
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminCategoryResponse:
    """Create a new global transaction category."""
    try:
        return create_global_category(db, payload)
    except AdminConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.patch(
    "/categories/{category_id}",
    response_model=AdminCategoryResponse,
    status_code=status.HTTP_200_OK,
)
def update_admin_category_endpoint(
    category_id: int,
    payload: AdminCategoryUpdateRequest,
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminCategoryResponse:
    """Rename or toggle active state of a global category."""
    try:
        return update_global_category(db, category_id, payload)
    except AdminResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AdminConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except AdminOperationNotAllowedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.delete(
    "/categories/{category_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_admin_category_endpoint(
    category_id: int,
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    """Delete a global category and reassign its transactions to 'Other'."""
    try:
        delete_global_category(db, category_id)
    except AdminResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AdminOperationNotAllowedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/gamification-rules",
    response_model=AdminGamificationRulesResponse,
    status_code=status.HTTP_200_OK,
)
def get_admin_gamification_rules_endpoint(
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminGamificationRulesResponse:
    """Return configurable gamification rewards and badge thresholds."""
    return get_gamification_rules(db)


@router.put(
    "/gamification-rules",
    response_model=AdminGamificationRulesResponse,
    status_code=status.HTTP_200_OK,
)
def update_admin_gamification_rules_endpoint(
    payload: AdminGamificationRulesUpdateRequest,
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminGamificationRulesResponse:
    """Update gamification rewards and badge milestone thresholds."""
    return update_gamification_rules(db, payload)


@router.get("/audit-log.csv", status_code=status.HTTP_200_OK)
def export_admin_audit_log_endpoint(
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    """Export platform user governance audit snapshot as CSV."""
    csv_body = build_audit_log_csv(db)
    return Response(
        content=csv_body,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="balanceup-audit-log.csv"'},
    )
