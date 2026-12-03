from datetime import date
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.enums import CategoryType, GoalStatus, UserRole
from app.models.finance import Category, SavingsGoal, Transaction
from app.models.user import User
from app.services.dashboard_service import compute_savings_rate, shift_month_start


def _create_user(db: Session, *, email: str, is_active: bool = True) -> User:
    user = User(
        email=email,
        display_name="Dashboard Test User",
        password_hash=hash_password("password123"),
        role=UserRole.USER,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _auth_headers(user: User) -> dict[str, str]:
    token = create_access_token(user_id=user.id, role=user.role)
    return {"Authorization": f"Bearer {token}"}


def _get_global_category(db: Session, name: str, cat_type: CategoryType) -> Category:
    category = db.scalar(
        select(Category).where(
            Category.user_id.is_(None),
            Category.name == name,
            Category.type == cat_type,
        )
    )
    assert category is not None
    return category


def test_dashboard_pure_helpers() -> None:
    assert shift_month_start(date(2026, 2, 1), -5) == date(2025, 9, 1)
    assert shift_month_start(date(2026, 11, 1), 2) == date(2027, 1, 1)

    assert compute_savings_rate(Decimal("0.00"), Decimal("-100.00")) == 0.0
    assert compute_savings_rate(Decimal("2800.00"), Decimal("850.00")) == 30.4
    assert compute_savings_rate(Decimal("1000.00"), Decimal("-200.00")) == -20.0


def test_dashboard_requires_auth_and_validates_month(
    client: TestClient, db_session: Session
) -> None:
    assert client.get("/api/v1/dashboard").status_code == 401

    inactive = _create_user(db_session, email="inactive-dash@example.com", is_active=False)
    assert client.get("/api/v1/dashboard", headers=_auth_headers(inactive)).status_code == 403

    active = _create_user(db_session, email="badmonth-dash@example.com")
    assert (
        client.get("/api/v1/dashboard?month=invalid", headers=_auth_headers(active)).status_code
        == 422
    )


def test_dashboard_empty_state_returns_zeroed_kpis_and_six_month_trend(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="empty-dash@example.com")
    res = client.get("/api/v1/dashboard?month=2026-02", headers=_auth_headers(user))
    assert res.status_code == 200
    data = res.json()

    assert data["month"] == "2026-02-01"
    assert Decimal(data["summary"]["total_income"]) == Decimal("0.00")
    assert Decimal(data["summary"]["total_spent"]) == Decimal("0.00")
    assert Decimal(data["summary"]["current_balance"]) == Decimal("0.00")
    assert data["summary"]["savings_rate_pct"] == 0.0
    assert data["category_breakdown"] == []
    assert [point["month_key"] for point in data["monthly_trends"]] == [
        "2025-09",
        "2025-10",
        "2025-11",
        "2025-12",
        "2026-01",
        "2026-02",
    ]
    assert data["budget_summary"]["budgets"] == []
    assert data["budget_summary"]["alerts"] == []
    assert data["savings_goals"]["goals"] == []
    assert data["recent_transactions"] == []


def test_dashboard_aggregates_kpis_charts_alerts_goals_and_recent_transactions(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="full-dash@example.com")
    other = _create_user(db_session, email="other-dash@example.com")
    headers = _auth_headers(user)

    salary = _get_global_category(db_session, "Salary", CategoryType.INCOME)
    scholarship = _get_global_category(db_session, "Scholarship", CategoryType.INCOME)
    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)
    housing = _get_global_category(db_session, "Housing & Rent", CategoryType.EXPENSE)
    utilities = _get_global_category(db_session, "Utilities", CategoryType.EXPENSE)

    db_session.add_all(
        [
            # Prior month (October 2026) data for 6-month trend
            Transaction(
                user_id=user.id,
                category_id=salary.id,
                amount=Decimal("2000.00"),
                transaction_date=date(2026, 10, 5),
                description="Oct Salary",
            ),
            Transaction(
                user_id=user.id,
                category_id=groceries.id,
                amount=Decimal("400.00"),
                transaction_date=date(2026, 10, 12),
                description="Oct Groceries",
            ),
            # Target month (November 2026) income: 1600 + 1200 = 2800
            Transaction(
                user_id=user.id,
                category_id=salary.id,
                amount=Decimal("1600.00"),
                transaction_date=date(2026, 11, 2),
                description="Nov Salary",
            ),
            Transaction(
                user_id=user.id,
                category_id=scholarship.id,
                amount=Decimal("1200.00"),
                transaction_date=date(2026, 11, 22),
                description="Scholarship",
            ),
            # Target month expenses: Groceries 450, Housing 400, Utilities 350 -> total 1200
            Transaction(
                user_id=user.id,
                category_id=groceries.id,
                amount=Decimal("330.00"),
                transaction_date=date(2026, 11, 10),
                description="Lidl",
            ),
            Transaction(
                user_id=user.id,
                category_id=groceries.id,
                amount=Decimal("120.00"),
                transaction_date=date(2026, 11, 25),
                description="Carrefour",
            ),
            Transaction(
                user_id=user.id,
                category_id=housing.id,
                amount=Decimal("400.00"),
                transaction_date=date(2026, 11, 1),
                description="Dorm rent",
            ),
            Transaction(
                user_id=user.id,
                category_id=utilities.id,
                amount=Decimal("350.00"),
                transaction_date=date(2026, 11, 18),
                description="Utilities bill",
            ),
            # Other user's data must remain isolated
            Transaction(
                user_id=other.id,
                category_id=salary.id,
                amount=Decimal("9999.00"),
                transaction_date=date(2026, 11, 15),
                description="Other user income",
            ),
            # Savings goals: 1 active, 1 achieved, 1 cancelled (excluded from dashboard)
            SavingsGoal(
                user_id=user.id,
                name="Emergency Fund",
                target_amount=Decimal("1000.00"),
                saved_amount=Decimal("400.00"),
                deadline=date(2027, 3, 1),
                status=GoalStatus.ACTIVE,
            ),
            SavingsGoal(
                user_id=user.id,
                name="Headphones",
                target_amount=Decimal("500.00"),
                saved_amount=Decimal("500.00"),
                status=GoalStatus.ACHIEVED,
            ),
            SavingsGoal(
                user_id=user.id,
                name="Old Goal",
                target_amount=Decimal("300.00"),
                saved_amount=Decimal("50.00"),
                status=GoalStatus.CANCELLED,
            ),
            SavingsGoal(
                user_id=other.id,
                name="Other User Goal",
                target_amount=Decimal("2000.00"),
                saved_amount=Decimal("1000.00"),
                status=GoalStatus.ACTIVE,
            ),
        ]
    )
    db_session.commit()

    # Configure category budgets:
    # Groceries: 450/500 = 90% -> warning_80
    # Housing: 400/800 = 50% -> under_80
    # Utilities: 350/350 = 100% -> exceeded
    for cat, limit in ((groceries, "500.00"), (housing, "800.00"), (utilities, "350.00")):
        assert (
            client.put(
                "/api/v1/budgets",
                headers=headers,
                json={"category_id": cat.id, "month": "2026-11", "limit_amount": limit},
            ).status_code
            == 200
        )

    res = client.get("/api/v1/dashboard?month=2026-11", headers=headers)
    assert res.status_code == 200
    data = res.json()

    # KPI summary
    summary = data["summary"]
    assert Decimal(summary["total_income"]) == Decimal("2800.00")
    assert Decimal(summary["total_spent"]) == Decimal("1200.00")
    assert Decimal(summary["current_balance"]) == Decimal("1600.00")
    assert summary["savings_rate_pct"] == 57.1
    assert summary["income_transaction_count"] == 2
    assert summary["expense_category_count"] == 3
    assert summary["top_income_categories"] == ["Salary", "Scholarship"]

    # Category breakdown sorted descending by amount
    breakdown = data["category_breakdown"]
    assert [item["category_name"] for item in breakdown] == [
        "Groceries",
        "Housing & Rent",
        "Utilities",
    ]
    assert Decimal(breakdown[0]["amount"]) == Decimal("450.00")
    assert breakdown[0]["percentage_share"] == 37.5

    # 6-month trend ends in 2026-11 and includes October & November figures
    trends_by_key = {point["month_key"]: point for point in data["monthly_trends"]}
    assert len(data["monthly_trends"]) == 6
    assert list(trends_by_key.keys()) == [
        "2026-06",
        "2026-07",
        "2026-08",
        "2026-09",
        "2026-10",
        "2026-11",
    ]
    assert Decimal(trends_by_key["2026-10"]["total_income"]) == Decimal("2000.00")
    assert Decimal(trends_by_key["2026-10"]["total_spent"]) == Decimal("400.00")
    assert Decimal(trends_by_key["2026-11"]["total_income"]) == Decimal("2800.00")
    assert Decimal(trends_by_key["2026-11"]["total_spent"]) == Decimal("1200.00")

    # Budget summary & constructive alerts
    budget_summary = data["budget_summary"]
    assert budget_summary["on_track_count"] == 1
    assert budget_summary["warning_count"] == 1
    assert budget_summary["exceeded_count"] == 1
    assert [alert["category_name"] for alert in budget_summary["alerts"]] == [
        "Utilities",
        "Groceries",
    ]
    assert budget_summary["alerts"][0]["alert_level"] == "exceeded"
    assert budget_summary["alerts"][1]["alert_level"] == "warning_80"

    # Savings goals summary excludes cancelled and other user's goals
    goals = data["savings_goals"]
    assert goals["active_count"] == 1
    assert goals["achieved_count"] == 1
    assert Decimal(goals["total_saved"]) == Decimal("900.00")
    assert Decimal(goals["total_target"]) == Decimal("1500.00")
    assert goals["overall_progress_pct"] == 60.0
    assert [item["name"] for item in goals["goals"]] == ["Emergency Fund", "Headphones"]

    # Recent transactions: capped at 5, newest date first, only November 2026
    recent = data["recent_transactions"]
    assert len(recent) == 5
    assert [tx["description"] for tx in recent] == [
        "Carrefour",
        "Scholarship",
        "Utilities bill",
        "Lidl",
        "Nov Salary",
    ]
