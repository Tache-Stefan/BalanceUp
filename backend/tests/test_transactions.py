from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.enums import CategoryType, UserRole
from app.models.finance import Category
from app.models.user import User


def _create_user(
    db: Session,
    *,
    email: str,
    is_active: bool = True,
    current_streak_days: int = 0,
    last_activity_date: date | None = None,
) -> User:
    user = User(
        email=email,
        display_name="Tx Test User",
        password_hash=hash_password("password123"),
        role=UserRole.USER,
        is_active=is_active,
        current_streak_days=current_streak_days,
        last_activity_date=last_activity_date,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _auth_headers(user: User, *, timezone: str | None = None) -> dict[str, str]:
    token = create_access_token(user_id=user.id, role=user.role)
    headers = {"Authorization": f"Bearer {token}"}
    if timezone is not None:
        headers["X-Timezone"] = timezone
    return headers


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


def test_transactions_require_active_authenticated_user(
    client: TestClient, db_session: Session
) -> None:
    assert client.get("/api/v1/transactions").status_code == 401
    assert client.post("/api/v1/transactions", json={}).status_code == 401
    assert client.patch("/api/v1/transactions/1", json={}).status_code == 401
    assert client.delete("/api/v1/transactions/1").status_code == 401

    inactive_user = _create_user(db_session, email="inactive-tx@example.com", is_active=False)
    res = client.get("/api/v1/transactions", headers=_auth_headers(inactive_user))
    assert res.status_code == 403


def test_create_transaction_creates_record_and_updates_streak(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="create-tx@example.com")
    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)

    res = client.post(
        "/api/v1/transactions",
        headers=_auth_headers(user, timezone="Europe/Bucharest"),
        json={
            "category_id": groceries.id,
            "amount": "45.50",
            "transaction_date": "2026-11-29",
            "description": "   Weekly market   ",
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["user_id"] == user.id
    assert data["category_id"] == groceries.id
    assert data["category"] == {
        "id": groceries.id,
        "name": "Groceries",
        "type": "expense",
    }
    assert Decimal(data["amount"]) == Decimal("45.50")
    assert data["transaction_date"] == "2026-11-29"
    assert data["description"] == "Weekly market"
    assert data["imported_from_csv"] is False
    assert data["external_reference_id"] is None

    db_session.refresh(user)
    assert user.current_streak_days == 1
    assert user.last_activity_date is not None

    # Second transaction on the same day must not double-increment the streak
    second_res = client.post(
        "/api/v1/transactions",
        headers=_auth_headers(user, timezone="Europe/Bucharest"),
        json={
            "category_id": groceries.id,
            "amount": "12.00",
            "transaction_date": "2026-11-29",
            "description": "   ",
        },
    )
    assert second_res.status_code == 201
    assert second_res.json()["description"] is None

    db_session.refresh(user)
    assert user.current_streak_days == 1


def test_streak_increments_from_yesterday_and_resets_after_gap(
    client: TestClient, db_session: Session
) -> None:
    today_utc = datetime.now(UTC).date()
    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)

    consecutive_user = _create_user(
        db_session,
        email="streak-continue@example.com",
        current_streak_days=3,
        last_activity_date=today_utc - timedelta(days=1),
    )
    res_continue = client.post(
        "/api/v1/transactions",
        headers=_auth_headers(consecutive_user),
        json={
            "category_id": groceries.id,
            "amount": "10.00",
            "transaction_date": today_utc.isoformat(),
        },
    )
    assert res_continue.status_code == 201
    db_session.refresh(consecutive_user)
    assert consecutive_user.current_streak_days == 4
    assert consecutive_user.last_activity_date == today_utc

    gapped_user = _create_user(
        db_session,
        email="streak-reset@example.com",
        current_streak_days=5,
        last_activity_date=today_utc - timedelta(days=2),
    )
    res_reset = client.post(
        "/api/v1/transactions",
        headers=_auth_headers(gapped_user),
        json={
            "category_id": groceries.id,
            "amount": "20.00",
            "transaction_date": today_utc.isoformat(),
        },
    )
    assert res_reset.status_code == 201
    db_session.refresh(gapped_user)
    assert gapped_user.current_streak_days == 1
    assert gapped_user.last_activity_date == today_utc


@pytest.mark.parametrize(
    "payload",
    [
        {"category_id": 0, "amount": "10.00", "transaction_date": "2026-11-29"},
        {"category_id": 1, "amount": "0", "transaction_date": "2026-11-29"},
        {"category_id": 1, "amount": "-5.00", "transaction_date": "2026-11-29"},
        {"category_id": 1, "amount": "10.123", "transaction_date": "2026-11-29"},
        {"category_id": 1, "amount": "10.00", "transaction_date": "not-a-date"},
    ],
)
def test_create_transaction_validates_payload(
    client: TestClient, db_session: Session, payload: dict[str, object]
) -> None:
    user = _create_user(db_session, email="validate-tx@example.com")
    res = client.post("/api/v1/transactions", headers=_auth_headers(user), json=payload)
    assert res.status_code == 422


def test_create_transaction_rejects_inaccessible_inactive_category_and_bad_timezone(
    client: TestClient, db_session: Session
) -> None:
    owner = _create_user(db_session, email="cat-access-owner@example.com")
    other = _create_user(db_session, email="cat-access-other@example.com")

    other_personal = Category(
        user_id=other.id,
        name="Other Private",
        type=CategoryType.EXPENSE,
        is_active=True,
    )
    inactive_global = Category(
        user_id=None,
        name="Inactive Global",
        type=CategoryType.EXPENSE,
        is_active=False,
    )
    db_session.add_all([other_personal, inactive_global])
    db_session.commit()

    bad_tz = client.post(
        "/api/v1/transactions",
        headers=_auth_headers(owner, timezone="Invalid/Zone"),
        json={
            "category_id": inactive_global.id,
            "amount": "15.00",
            "transaction_date": "2026-11-29",
        },
    )
    assert bad_tz.status_code == 422

    missing_cat = client.post(
        "/api/v1/transactions",
        headers=_auth_headers(owner),
        json={
            "category_id": 999_999_999,
            "amount": "15.00",
            "transaction_date": "2026-11-29",
        },
    )
    assert missing_cat.status_code == 404

    other_cat = client.post(
        "/api/v1/transactions",
        headers=_auth_headers(owner),
        json={
            "category_id": other_personal.id,
            "amount": "15.00",
            "transaction_date": "2026-11-29",
        },
    )
    assert other_cat.status_code == 404

    inactive_cat = client.post(
        "/api/v1/transactions",
        headers=_auth_headers(owner),
        json={
            "category_id": inactive_global.id,
            "amount": "15.00",
            "transaction_date": "2026-11-29",
        },
    )
    assert inactive_cat.status_code == 400


def test_list_transactions_filters_and_isolates_by_user(
    client: TestClient, db_session: Session
) -> None:
    user_a = _create_user(db_session, email="tx-user-a@example.com")
    user_b = _create_user(db_session, email="tx-user-b@example.com")
    headers_a = _auth_headers(user_a)
    headers_b = _auth_headers(user_b)

    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)
    transport = _get_global_category(db_session, "Transportation", CategoryType.EXPENSE)
    salary = _get_global_category(db_session, "Salary", CategoryType.INCOME)

    entries_a = [
        {
            "category_id": salary.id,
            "amount": "2500.00",
            "transaction_date": "2026-11-01",
            "description": "November salary",
        },
        {
            "category_id": groceries.id,
            "amount": "120.50",
            "transaction_date": "2026-11-10",
            "description": "100% organic groceries",
        },
        {
            "category_id": transport.id,
            "amount": "35.00",
            "transaction_date": "2026-11-20",
            "description": "Metro pass",
        },
    ]
    for entry in entries_a:
        assert client.post("/api/v1/transactions", headers=headers_a, json=entry).status_code == 201

    assert (
        client.post(
            "/api/v1/transactions",
            headers=headers_b,
            json={
                "category_id": groceries.id,
                "amount": "999.00",
                "transaction_date": "2026-11-15",
                "description": "User B private entry",
            },
        ).status_code
        == 201
    )

    all_a = client.get("/api/v1/transactions", headers=headers_a)
    assert all_a.status_code == 200
    items = all_a.json()
    assert len(items) == 3
    # Ordered newest transaction_date first
    assert [item["transaction_date"] for item in items] == [
        "2026-11-20",
        "2026-11-10",
        "2026-11-01",
    ]
    assert all(item["user_id"] == user_a.id for item in items)

    income_only = client.get("/api/v1/transactions?type=income", headers=headers_a)
    assert income_only.status_code == 200
    assert len(income_only.json()) == 1
    assert income_only.json()[0]["category"]["name"] == "Salary"

    by_category = client.get(f"/api/v1/transactions?category_id={groceries.id}", headers=headers_a)
    assert by_category.status_code == 200
    assert len(by_category.json()) == 1

    by_date_range = client.get(
        "/api/v1/transactions?start_date=2026-11-05&end_date=2026-11-15",
        headers=headers_a,
    )
    assert by_date_range.status_code == 200
    assert len(by_date_range.json()) == 1
    assert by_date_range.json()[0]["transaction_date"] == "2026-11-10"

    # LIKE wildcards in search must be escaped literally
    by_percent = client.get("/api/v1/transactions?search=100%25", headers=headers_a)
    assert by_percent.status_code == 200
    assert len(by_percent.json()) == 1
    assert by_percent.json()[0]["description"] == "100% organic groceries"

    by_cat_name = client.get("/api/v1/transactions?search=transport", headers=headers_a)
    assert by_cat_name.status_code == 200
    assert len(by_cat_name.json()) == 1
    assert by_cat_name.json()[0]["description"] == "Metro pass"

    paged = client.get("/api/v1/transactions?limit=1&offset=1", headers=headers_a)
    assert paged.status_code == 200
    assert len(paged.json()) == 1
    assert paged.json()[0]["transaction_date"] == "2026-11-10"

    bad_dates = client.get(
        "/api/v1/transactions?start_date=2026-11-20&end_date=2026-11-01",
        headers=headers_a,
    )
    assert bad_dates.status_code == 422


def test_get_update_and_delete_transaction_lifecycle_and_isolation(
    client: TestClient, db_session: Session
) -> None:
    today_utc = datetime.now(UTC).date()
    owner = _create_user(
        db_session,
        email="crud-owner@example.com",
        current_streak_days=2,
        last_activity_date=today_utc - timedelta(days=1),
    )
    other = _create_user(db_session, email="crud-other@example.com")
    owner_headers = _auth_headers(owner)
    other_headers = _auth_headers(other)

    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)
    utilities = _get_global_category(db_session, "Utilities", CategoryType.EXPENSE)

    create_res = client.post(
        "/api/v1/transactions",
        headers=owner_headers,
        json={
            "category_id": groceries.id,
            "amount": "60.00",
            "transaction_date": "2026-11-28",
            "description": "Initial note",
        },
    )
    assert create_res.status_code == 201
    tx_id = create_res.json()["id"]
    initial_updated_at = create_res.json()["updated_at"]

    # Owner can fetch single transaction; another user gets 404
    get_res = client.get(f"/api/v1/transactions/{tx_id}", headers=owner_headers)
    assert get_res.status_code == 200
    assert get_res.json()["id"] == tx_id
    assert client.get(f"/api/v1/transactions/{tx_id}", headers=other_headers).status_code == 404

    # Other user cannot update or delete
    assert (
        client.patch(
            f"/api/v1/transactions/{tx_id}",
            headers=other_headers,
            json={"amount": "1.00"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/transactions/{tx_id}", headers=other_headers).status_code == 404

    # Rejects explicit null for non-nullable fields
    assert (
        client.patch(
            f"/api/v1/transactions/{tx_id}",
            headers=owner_headers,
            json={"amount": None},
        ).status_code
        == 422
    )

    # Partial update preserves omitted description and updates specified fields
    patch_amount = client.patch(
        f"/api/v1/transactions/{tx_id}",
        headers=owner_headers,
        json={"category_id": utilities.id, "amount": "75.25"},
    )
    assert patch_amount.status_code == 200
    patched_data = patch_amount.json()
    assert patched_data["category_id"] == utilities.id
    assert patched_data["category"]["name"] == "Utilities"
    assert Decimal(patched_data["amount"]) == Decimal("75.25")
    assert patched_data["description"] == "Initial note"
    assert patched_data["updated_at"] >= initial_updated_at

    # Clearing description explicitly sets it to None
    clear_desc = client.patch(
        f"/api/v1/transactions/{tx_id}",
        headers=owner_headers,
        json={"description": None},
    )
    assert clear_desc.status_code == 200
    assert clear_desc.json()["description"] is None

    db_session.refresh(owner)
    streak_before_delete = owner.current_streak_days

    # Delete succeeds and does not alter streak
    delete_res = client.delete(f"/api/v1/transactions/{tx_id}", headers=owner_headers)
    assert delete_res.status_code == 204
    assert client.get(f"/api/v1/transactions/{tx_id}", headers=owner_headers).status_code == 404
    assert client.delete(f"/api/v1/transactions/{tx_id}", headers=owner_headers).status_code == 404

    db_session.refresh(owner)
    assert owner.current_streak_days == streak_before_delete
