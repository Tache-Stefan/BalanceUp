from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_active_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.dashboard import DashboardResponse
from app.services.budget_service import InvalidMonthFormatError, parse_month_param
from app.services.dashboard_service import get_dashboard_overview

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("", response_model=DashboardResponse, status_code=status.HTTP_200_OK)
def get_dashboard_endpoint(
    month: str | None = Query(default=None, description="Target month in YYYY-MM format."),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> DashboardResponse:
    """Return aggregated KPIs, charts, budget alerts, savings goals, and recent transactions."""
    try:
        parsed_month = parse_month_param(month)
    except InvalidMonthFormatError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    return get_dashboard_overview(db, user_id=current_user.id, month=parsed_month)
