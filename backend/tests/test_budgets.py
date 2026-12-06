from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.enums import CategoryType, UserRole
from app.models.finance import Category, Transaction
from app.models.user import User
from app.services.budget_service import build_constructive_alert_text


def _create_user(db: Session, *, email: str, is_active: bool = True) -> User:
    user = User(
        email=email,
        display_name="Budget Test User",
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


def test_budgets_require_active_authenticated_user(client: TestClient, db_session: Session) -> None:
    assert client.get("/api/v1/budgets").status_code == 401
    assert client.put("/api/v1/budgets", json={}).status_code == 401
    assert client.delete("/api/v1/budgets/1").status_code == 401

    inactive_user = _create_user(db_session, email="inactive-budget@example.com", is_active=False)
    res = client.get("/api/v1/budgets", headers=_auth_headers(inactive_user))
    assert res.status_code == 403


def test_upsert_list_and_delete_monthly_budgets_with_spending_progress(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="budget-owner@example.com")
    other = _create_user(db_session, email="budget-other@example.com")
    headers = _auth_headers(user)
    other_headers = _auth_headers(other)

    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)
    entertainment = _get_global_category(db_session, "Entertainment", CategoryType.EXPENSE)

    # Record November 2026 expenses (plus one December expense that must not count in November)
    db_session.add_all(
        [
            Transaction(
                user_id=user.id,
                category_id=groceries.id,
                amount=Decimal("650.00"),
                transaction_date="2026-11-10",
                description="Supermarket",
            ),
            Transaction(
                user_id=user.id,
                category_id=groceries.id,
                amount=Decimal("100.00"),
                transaction_date="2026-12-01",
                description="December groceries",
            ),
            Transaction(
                user_id=user.id,
                category_id=entertainment.id,
                amount=Decimal("120.00"),
                transaction_date="2026-11-12",
                description="Cinema",
            ),
            Transaction(
                user_id=other.id,
                category_id=groceries.id,
                amount=Decimal("500.00"),
                transaction_date="2026-11-15",
                description="Other user groceries",
            ),
        ]
    )
    db_session.commit()

    # Create Groceries limit of 800 (650/800 = 81.25% -> 81.2 -> warning_80)
    create_groceries = client.put(
        "/api/v1/budgets",
        headers=headers,
        json={
            "category_id": groceries.id,
            "month": "2026-11",
            "limit_amount": "800.00",
        },
    )
    assert create_groceries.status_code == 200
    g_data = create_groceries.json()
    assert g_data["month"] == "2026-11-01"
    assert Decimal(g_data["limit_amount"]) == Decimal("800.00")
    assert Decimal(g_data["spent_amount"]) == Decimal("650.00")
    assert Decimal(g_data["remaining_amount"]) == Decimal("150.00")
    assert g_data["percentage_used"] == 81.2
    assert g_data["alert_level"] == "warning_80"

    # Create Entertainment limit of 300 (120/300 = 40.0% -> under_80)
    create_ent = client.put(
        "/api/v1/budgets",
        headers=headers,
        json={
            "category_id": entertainment.id,
            "month": "2026-11-15",
            "limit_amount": "300.00",
        },
    )
    assert create_ent.status_code == 200
    assert create_ent.json()["month"] == "2026-11-01"
    assert create_ent.json()["alert_level"] == "under_80"

    # Upsert Groceries limit down to 600 (650/600 = 108.3% -> exceeded)
    update_groceries = client.put(
        "/api/v1/budgets",
        headers=headers,
        json={
            "category_id": groceries.id,
            "month": "2026-11",
            "limit_amount": "600.00",
        },
    )
    assert update_groceries.status_code == 200
    assert update_groceries.json()["id"] == g_data["id"]
    assert Decimal(update_groceries.json()["remaining_amount"]) == Decimal("-50.00")
    assert update_groceries.json()["alert_level"] == "exceeded"

    # List overview for November 2026
    overview_res = client.get("/api/v1/budgets?month=2026-11", headers=headers)
    assert overview_res.status_code == 200
    overview = overview_res.json()
    assert overview["month"] == "2026-11-01"
    assert Decimal(overview["total_limit"]) == Decimal("900.00")
    assert Decimal(overview["total_spent"]) == Decimal("770.00")
    assert Decimal(overview["total_remaining"]) == Decimal("130.00")
    assert overview["overall_percentage"] == 85.6
    assert [item["category_name"] for item in overview["budgets"]] == [
        "Entertainment",
        "Groceries",
    ]

    # Recurring limits also appear in December 2026 with December-only spending (100.00)
    dec_res = client.get("/api/v1/budgets?month=2026-12", headers=headers)
    assert dec_res.status_code == 200
    dec_overview = dec_res.json()
    assert dec_overview["month"] == "2026-12-01"
    assert Decimal(dec_overview["total_limit"]) == Decimal("900.00")
    assert Decimal(dec_overview["total_spent"]) == Decimal("100.00")
    assert Decimal(dec_overview["total_remaining"]) == Decimal("800.00")
    assert [item["category_name"] for item in dec_overview["budgets"]] == [
        "Entertainment",
        "Groceries",
    ]

    # Other user cannot see or delete this budget
    assert (
        client.get("/api/v1/budgets?month=2026-11", headers=other_headers).json()["budgets"] == []
    )
    assert (
        client.delete(f"/api/v1/budgets/{g_data['id']}", headers=other_headers).status_code == 404
    )

    # Owner deletes budget and it is removed across all months
    assert client.delete(f"/api/v1/budgets/{g_data['id']}", headers=headers).status_code == 204
    assert client.delete(f"/api/v1/budgets/{g_data['id']}", headers=headers).status_code == 404
    dec_after_delete = client.get("/api/v1/budgets?month=2026-12", headers=headers).json()
    assert [item["category_name"] for item in dec_after_delete["budgets"]] == ["Entertainment"]


def test_upsert_budget_validation_and_category_guards(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="budget-guards@example.com")
    other = _create_user(db_session, email="budget-guards-other@example.com")
    headers = _auth_headers(user)

    salary = _get_global_category(db_session, "Salary", CategoryType.INCOME)
    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)

    inactive_cat = Category(
        user_id=None,
        name="Archived Expense",
        type=CategoryType.EXPENSE,
        is_active=False,
    )
    other_cat = Category(
        user_id=other.id,
        name="Other Private Expense",
        type=CategoryType.EXPENSE,
        is_active=True,
    )
    db_session.add_all([inactive_cat, other_cat])
    db_session.commit()

    # Invalid month query
    assert client.get("/api/v1/budgets?month=not-a-month", headers=headers).status_code == 422

    # Non-positive amount
    assert (
        client.put(
            "/api/v1/budgets",
            headers=headers,
            json={"category_id": groceries.id, "month": "2026-11", "limit_amount": "0"},
        ).status_code
        == 422
    )

    # Income category rejected
    assert (
        client.put(
            "/api/v1/budgets",
            headers=headers,
            json={"category_id": salary.id, "month": "2026-11", "limit_amount": "500.00"},
        ).status_code
        == 400
    )

    # Inactive category rejected
    assert (
        client.put(
            "/api/v1/budgets",
            headers=headers,
            json={"category_id": inactive_cat.id, "month": "2026-11", "limit_amount": "500.00"},
        ).status_code
        == 400
    )

    # Other user's private category returns 404
    assert (
        client.put(
            "/api/v1/budgets",
            headers=headers,
            json={"category_id": other_cat.id, "month": "2026-11", "limit_amount": "500.00"},
        ).status_code
        == 404
    )


def test_build_constructive_alert_text_unit() -> None:
    assert (
        build_constructive_alert_text(
            category_name="Groceries",
            alert_level="under_80",
            percentage_used=55.0,
            limit_amount=Decimal("500.00"),
            remaining_amount=Decimal("225.00"),
        )
        is None
    )

    warn = build_constructive_alert_text(
        category_name="Groceries",
        alert_level="warning_80",
        percentage_used=84.0,
        limit_amount=Decimal("500.00"),
        remaining_amount=Decimal("80.00"),
    )
    assert warn is not None
    assert "84.0%" in warn[0]
    assert "80 RON left" in warn[1]

    exact = build_constructive_alert_text(
        category_name="Utilities",
        alert_level="exceeded",
        percentage_used=100.0,
        limit_amount=Decimal("350.00"),
        remaining_amount=Decimal("0.00"),
    )
    assert exact is not None
    assert "100%" in exact[0]
    assert "350 RON" in exact[1]

    over = build_constructive_alert_text(
        category_name="Shopping",
        alert_level="exceeded",
        percentage_used=115.0,
        limit_amount=Decimal("400.00"),
        remaining_amount=Decimal("-60.00"),
    )
    assert over is not None
    assert "exceeded" in over[0].lower()
    assert "60 RON over" in over[1]


def test_monthly_budgets_emit_sorted_constructive_alerts(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="budget-alerts@example.com")
    headers = _auth_headers(user)

    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)
    utilities = _get_global_category(db_session, "Utilities", CategoryType.EXPENSE)
    entertainment = _get_global_category(db_session, "Entertainment", CategoryType.EXPENSE)

    db_session.add_all(
        [
            Transaction(
                user_id=user.id,
                category_id=groceries.id,
                amount=Decimal("420.00"),
                transaction_date="2026-11-05",
                description="Market",
            ),
            Transaction(
                user_id=user.id,
                category_id=utilities.id,
                amount=Decimal("360.00"),
                transaction_date="2026-11-07",
                description="Electricity",
            ),
            Transaction(
                user_id=user.id,
                category_id=entertainment.id,
                amount=Decimal("100.00"),
                transaction_date="2026-11-09",
                description="Cinema",
            ),
        ]
    )
    db_session.commit()

    # Groceries: 420/500 = 84% -> warning_80
    assert (
        client.put(
            "/api/v1/budgets",
            headers=headers,
            json={"category_id": groceries.id, "month": "2026-11", "limit_amount": "500.00"},
        ).status_code
        == 200
    )
    # Utilities: 360/300 = 120% -> exceeded
    assert (
        client.put(
            "/api/v1/budgets",
            headers=headers,
            json={"category_id": utilities.id, "month": "2026-11", "limit_amount": "300.00"},
        ).status_code
        == 200
    )
    # Entertainment: 100/300 = 33.3% -> under_80 (no alert)
    assert (
        client.put(
            "/api/v1/budgets",
            headers=headers,
            json={"category_id": entertainment.id, "month": "2026-11", "limit_amount": "300.00"},
        ).status_code
        == 200
    )

    res = client.get("/api/v1/budgets?month=2026-11", headers=headers)
    assert res.status_code == 200
    data = res.json()

    budgets_by_name = {item["category_name"]: item for item in data["budgets"]}
    assert budgets_by_name["Entertainment"]["alert_message"] is None
    assert budgets_by_name["Groceries"]["alert_message"] is not None
    assert budgets_by_name["Utilities"]["alert_message"] is not None

    alerts = data["alerts"]
    assert len(alerts) == 2
    assert alerts[0]["category_name"] == "Utilities"
    assert alerts[0]["alert_level"] == "exceeded"
    assert "60 RON over" in alerts[0]["message"]
    assert alerts[1]["category_name"] == "Groceries"
    assert alerts[1]["alert_level"] == "warning_80"
    assert "80 RON left" in alerts[1]["message"]


def test_configurable_alert_threshold_pct_triggers_and_clears_alerts(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="custom-threshold@example.com")
    headers = _auth_headers(user)
    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)

    db_session.add(
        Transaction(
            user_id=user.id,
            category_id=groceries.id,
            amount=Decimal("300.00"),
            transaction_date="2026-11-10",
            description="Weekly groceries",
        )
    )
    db_session.commit()

    # Invalid thresholds rejected (must be 10..100 in steps of 10)
    for invalid_pct in (0, 5, 55, 75, 101):
        bad_res = client.put(
            "/api/v1/budgets",
            headers=headers,
            json={
                "category_id": groceries.id,
                "month": "2026-11",
                "limit_amount": "500.00",
                "alert_threshold_pct": invalid_pct,
            },
        )
        assert bad_res.status_code == 422

    # 300/500 = 60% with custom threshold 50% -> triggers warning_80 alert
    low_threshold_res = client.put(
        "/api/v1/budgets",
        headers=headers,
        json={
            "category_id": groceries.id,
            "month": "2026-11",
            "limit_amount": "500.00",
            "alert_threshold_pct": 50,
        },
    )
    assert low_threshold_res.status_code == 200
    body = low_threshold_res.json()
    assert body["alert_threshold_pct"] == 50
    assert body["alert_level"] == "warning_80"
    assert body["alert_message"] is not None

    overview_res = client.get("/api/v1/budgets?month=2026-11", headers=headers)
    assert overview_res.status_code == 200
    overview = overview_res.json()
    assert len(overview["alerts"]) == 1
    assert overview["alerts"][0]["alert_threshold_pct"] == 50
    assert "50%" in overview["alerts"][0]["title"]

    # Raising threshold to 70% clears the warning because 60% < 70%
    raised_res = client.put(
        "/api/v1/budgets",
        headers=headers,
        json={
            "category_id": groceries.id,
            "month": "2026-11",
            "limit_amount": "500.00",
            "alert_threshold_pct": 70,
        },
    )
    assert raised_res.status_code == 200
    assert raised_res.json()["alert_threshold_pct"] == 70
    assert raised_res.json()["alert_level"] == "under_80"
    assert raised_res.json()["alert_message"] is None

    overview_after = client.get("/api/v1/budgets?month=2026-11", headers=headers).json()
    assert overview_after["alerts"] == []
