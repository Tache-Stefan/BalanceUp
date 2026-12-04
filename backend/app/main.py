import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import settings
from app.core.database import SessionLocal
from app.services.monthly_evaluation_service import run_monthly_evaluation

logger = logging.getLogger(__name__)


def _execute_monthly_evaluation_sync() -> None:
    """Run one monthly evaluation cycle inside an isolated synchronous DB session."""
    with SessionLocal() as db:
        result = run_monthly_evaluation(db)
        logger.info(
            "Monthly evaluation completed for %s: evaluated=%d awarded=%d settled=%d badges=%d",
            result.period_month.isoformat(),
            result.users_evaluated,
            result.users_awarded,
            result.challenges_settled,
            result.badges_awarded,
        )


async def _monthly_evaluation_loop() -> None:
    """Periodically evaluate previous-month budget compliance and settle expired challenges."""
    interval = max(60, int(settings.MONTHLY_EVALUATION_INTERVAL_SECONDS))
    while True:
        try:
            await asyncio.to_thread(_execute_monthly_evaluation_sync)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Monthly evaluation background cycle failed.")
        await asyncio.sleep(interval)


@asynccontextmanager
async def lifespan(_application: FastAPI) -> AsyncIterator[None]:
    """Manage background lifecycle tasks for the FastAPI application."""
    cron_task: asyncio.Task[None] | None = None
    if settings.ENABLE_MONTHLY_EVALUATION_CRON:
        cron_task = asyncio.create_task(_monthly_evaluation_loop())
    try:
        yield
    finally:
        if cron_task is not None:
            cron_task.cancel()
            with suppress(asyncio.CancelledError):
                await cron_task


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    application = FastAPI(
        title=settings.APP_NAME,
        debug=settings.DEBUG,
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(api_router, prefix=settings.API_V1_PREFIX)
    return application


app = create_app()
