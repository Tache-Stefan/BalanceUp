from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app import models  # noqa: F401
from app.core.config import settings
from app.core.database import Base, engine, get_db
from app.core.seed import seed_default_badges, seed_default_categories
from app.main import app as fastapi_app


@pytest.fixture(scope="session")
def ensure_schema() -> None:
    """Ensure all SQLAlchemy tables and default seed records exist on fresh PostgreSQL instances."""
    settings.ENABLE_MONTHLY_EVALUATION_CRON = False
    Base.metadata.create_all(bind=engine)
    with Session(bind=engine) as session:
        session.execute(
            text(
                "ALTER TABLE savings_goals "
                "ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()"
            )
        )
        session.execute(
            text(
                "ALTER TABLE articles "
                "ADD COLUMN IF NOT EXISTS topic VARCHAR(50) NOT NULL DEFAULT 'Basics'"
            )
        )
        session.execute(
            text(
                "ALTER TABLE articles "
                "ADD COLUMN IF NOT EXISTS reading_time_minutes SMALLINT NOT NULL DEFAULT 3"
            )
        )
        session.execute(
            text("ALTER TABLE moderator_profiles ADD COLUMN IF NOT EXISTS headline VARCHAR(160)")
        )
        session.execute(
            text("ALTER TABLE moderator_profiles ADD COLUMN IF NOT EXISTS education TEXT")
        )
        session.execute(
            text("ALTER TABLE moderator_profiles ADD COLUMN IF NOT EXISTS methodology TEXT")
        )
        session.execute(
            text(
                "ALTER TABLE moderator_profiles "
                "ADD COLUMN IF NOT EXISTS plan_title VARCHAR(160) NOT NULL "
                "DEFAULT 'Personalized Saving Plan'"
            )
        )
        session.execute(
            text(
                "ALTER TABLE moderator_profiles "
                "ADD COLUMN IF NOT EXISTS plan_highlights JSONB NOT NULL DEFAULT '[]'::jsonb"
            )
        )
        session.execute(
            text(
                "ALTER TABLE moderator_profiles "
                "ADD COLUMN IF NOT EXISTS is_listed BOOLEAN NOT NULL DEFAULT TRUE"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests "
                "ADD COLUMN IF NOT EXISTS review_rating NUMERIC(2,1)"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests " "ADD COLUMN IF NOT EXISTS review_comment TEXT"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests "
                "ADD COLUMN IF NOT EXISTS review_created_at TIMESTAMPTZ"
            )
        )
        session.execute(
            text("ALTER TABLE consultation_requests " "ADD COLUMN IF NOT EXISTS advisor_reply TEXT")
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests "
                "ADD COLUMN IF NOT EXISTS advisor_replied_at TIMESTAMPTZ"
            )
        )
        session.execute(
            text(
                "ALTER TABLE monthly_budgets "
                "ADD COLUMN IF NOT EXISTS alert_threshold_pct SMALLINT NOT NULL DEFAULT 80"
            )
        )
        session.execute(
            text(
                "ALTER TABLE moderator_profiles "
                "ADD COLUMN IF NOT EXISTS plan_duration_value SMALLINT NOT NULL DEFAULT 30"
            )
        )
        session.execute(
            text(
                "ALTER TABLE moderator_profiles "
                "ADD COLUMN IF NOT EXISTS plan_duration_unit VARCHAR(16) NOT NULL DEFAULT 'days'"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests "
                "ADD COLUMN IF NOT EXISTS plan_title_snapshot VARCHAR(160)"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests "
                "ADD COLUMN IF NOT EXISTS plan_highlights_snapshot JSONB"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests "
                "ADD COLUMN IF NOT EXISTS plan_price_snapshot NUMERIC(10, 2)"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests "
                "ADD COLUMN IF NOT EXISTS plan_currency_snapshot VARCHAR(3)"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests "
                "ADD COLUMN IF NOT EXISTS plan_duration_value_snapshot SMALLINT"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests "
                "ADD COLUMN IF NOT EXISTS plan_duration_unit_snapshot VARCHAR(16)"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests "
                "ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ"
            )
        )
        session.execute(
            text(
                "ALTER TABLE consultation_requests " "ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ"
            )
        )
        seed_default_categories(session)
        seed_default_badges(session)
        session.commit()


@pytest.fixture()
def db_session(ensure_schema: None) -> Generator[Session, None, None]:
    """Yield a PostgreSQL session wrapped in a transaction that rolls back after each test."""
    del ensure_schema
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Yield a FastAPI TestClient wired to the isolated transactional test session."""

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    fastapi_app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(fastapi_app) as test_client:
            yield test_client
    finally:
        fastapi_app.dependency_overrides.clear()
