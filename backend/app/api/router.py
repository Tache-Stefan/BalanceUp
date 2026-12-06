from fastapi import APIRouter

from app.api.routes.admin import router as admin_router
from app.api.routes.advisors import router as advisors_router
from app.api.routes.articles import router as articles_router
from app.api.routes.auth import router as auth_router
from app.api.routes.budgets import router as budgets_router
from app.api.routes.categories import router as categories_router
from app.api.routes.dashboard import router as dashboard_router
from app.api.routes.gamification import router as gamification_router
from app.api.routes.savings_goals import router as savings_goals_router
from app.api.routes.transactions import router as transactions_router

api_router = APIRouter()
api_router.include_router(admin_router)
api_router.include_router(advisors_router)
api_router.include_router(articles_router)
api_router.include_router(auth_router)
api_router.include_router(budgets_router)
api_router.include_router(categories_router)
api_router.include_router(dashboard_router)
api_router.include_router(gamification_router)
api_router.include_router(savings_goals_router)
api_router.include_router(transactions_router)


@api_router.get("/health", tags=["health"])
def health_check() -> dict[str, str]:
    """Basic liveness endpoint for the API."""
    return {"status": "ok"}
