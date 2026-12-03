from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.enums import UserRole
from app.models.user import User
from app.services.savings_goal_service import compute_goal_progress


def _create_user(db: Session, *, email: str, is_active: bool = True) -> User:
    user = User(
        email=email,
        display_name="Savings Test User",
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


def test_compute_goal_progress_unit() -> None:
    remaining, pct = compute_goal_progress(Decimal("250.00"), Decimal("1000.00"))
    assert remaining == Decimal("750.00")
    assert pct == 25.0

    remaining_over, pct_over = compute_goal_progress(Decimal("1200.00"), Decimal("1000.00"))
    assert remaining_over == Decimal("0.00")
    assert pct_over == 100.0


def test_savings_goals_require_active_authenticated_user(
    client: TestClient, db_session: Session
) -> None:
    assert client.get("/api/v1/savings-goals").status_code == 401
    assert client.post("/api/v1/savings-goals", json={}).status_code == 401
    assert client.patch("/api/v1/savings-goals/1", json={}).status_code == 401
    assert client.post("/api/v1/savings-goals/1/contribute", json={}).status_code == 401
    assert client.delete("/api/v1/savings-goals/1").status_code == 401

    inactive = _create_user(db_session, email="inactive-goal@example.com", is_active=False)
    assert client.get("/api/v1/savings-goals", headers=_auth_headers(inactive)).status_code == 403


def test_savings_goals_crud_contribute_auto_achieve_and_isolation(
    client: TestClient, db_session: Session
) -> None:
    owner = _create_user(db_session, email="goal-owner@example.com")
    other = _create_user(db_session, email="goal-other@example.com")
    headers = _auth_headers(owner)
    other_headers = _auth_headers(other)

    # Create active goal
    create_res = client.post(
        "/api/v1/savings-goals",
        headers=headers,
        json={
            "name": "  Emergency Fund  ",
            "target_amount": "1000.00",
            "saved_amount": "250.00",
            "deadline": "2027-06-01",
        },
    )
    assert create_res.status_code == 201
    goal = create_res.json()
    goal_id = goal["id"]
    assert goal["name"] == "Emergency Fund"
    assert Decimal(goal["target_amount"]) == Decimal("1000.00")
    assert Decimal(goal["saved_amount"]) == Decimal("250.00")
    assert Decimal(goal["remaining_amount"]) == Decimal("750.00")
    assert goal["progress_percentage"] == 25.0
    assert goal["deadline"] == "2027-06-01"
    assert goal["status"] == "active"

    # Partial contribute keeps status active
    contrib1 = client.post(
        f"/api/v1/savings-goals/{goal_id}/contribute",
        headers=headers,
        json={"amount": "350.00"},
    )
    assert contrib1.status_code == 200
    assert Decimal(contrib1.json()["saved_amount"]) == Decimal("600.00")
    assert contrib1.json()["progress_percentage"] == 60.0
    assert contrib1.json()["status"] == "active"

    # Second contribute crosses target -> auto-marked achieved
    contrib2 = client.post(
        f"/api/v1/savings-goals/{goal_id}/contribute",
        headers=headers,
        json={"amount": "450.00"},
    )
    assert contrib2.status_code == 200
    assert Decimal(contrib2.json()["saved_amount"]) == Decimal("1050.00")
    assert Decimal(contrib2.json()["remaining_amount"]) == Decimal("0.00")
    assert contrib2.json()["progress_percentage"] == 100.0
    assert contrib2.json()["status"] == "achieved"

    # Raising target_amount above saved_amount transitions achieved back to active
    raise_target = client.patch(
        f"/api/v1/savings-goals/{goal_id}",
        headers=headers,
        json={"target_amount": "1500.00", "deadline": None},
    )
    assert raise_target.status_code == 200
    assert raise_target.json()["status"] == "active"
    assert raise_target.json()["deadline"] is None
    assert Decimal(raise_target.json()["remaining_amount"]) == Decimal("450.00")

    # Create a second already-achieved goal and verify status filter
    achieved_res = client.post(
        "/api/v1/savings-goals",
        headers=headers,
        json={
            "name": "New Laptop",
            "target_amount": "500.00",
            "saved_amount": "500.00",
        },
    )
    assert achieved_res.status_code == 201
    assert achieved_res.json()["status"] == "achieved"

    all_goals = client.get("/api/v1/savings-goals", headers=headers).json()
    assert [item["name"] for item in all_goals] == ["Emergency Fund", "New Laptop"]

    only_achieved = client.get("/api/v1/savings-goals?status=achieved", headers=headers).json()
    assert [item["name"] for item in only_achieved] == ["New Laptop"]

    # Cancelling a goal blocks further contributions
    cancel_res = client.patch(
        f"/api/v1/savings-goals/{goal_id}",
        headers=headers,
        json={"status": "cancelled"},
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "cancelled"

    blocked_contrib = client.post(
        f"/api/v1/savings-goals/{goal_id}/contribute",
        headers=headers,
        json={"amount": "50.00"},
    )
    assert blocked_contrib.status_code == 400

    # Other user cannot view, edit, contribute, or delete owner's goal
    assert client.get("/api/v1/savings-goals", headers=other_headers).json() == []
    assert (
        client.patch(
            f"/api/v1/savings-goals/{goal_id}",
            headers=other_headers,
            json={"name": "Hijack"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/savings-goals/{goal_id}/contribute",
            headers=other_headers,
            json={"amount": "10.00"},
        ).status_code
        == 404
    )
    assert (
        client.delete(f"/api/v1/savings-goals/{goal_id}", headers=other_headers).status_code == 404
    )

    # Owner deletes goal cleanly
    assert client.delete(f"/api/v1/savings-goals/{goal_id}", headers=headers).status_code == 204
    assert client.delete(f"/api/v1/savings-goals/{goal_id}", headers=headers).status_code == 404


@pytest.mark.parametrize(
    "payload",
    [
        {"name": "   ", "target_amount": "500.00"},
        {"name": "Trip", "target_amount": "0"},
        {"name": "Trip", "target_amount": "-100.00"},
        {"name": "Trip", "target_amount": "500.00", "saved_amount": "-10.00"},
        {"name": "Trip", "target_amount": "500.123"},
    ],
)
def test_create_savings_goal_validation(
    client: TestClient, db_session: Session, payload: dict[str, object]
) -> None:
    user = _create_user(db_session, email="goal-validation@example.com")
    res = client.post("/api/v1/savings-goals", headers=_auth_headers(user), json=payload)
    assert res.status_code == 422


def test_update_and_contribute_validation(client: TestClient, db_session: Session) -> None:
    user = _create_user(db_session, email="goal-patch-val@example.com")
    headers = _auth_headers(user)

    goal = client.post(
        "/api/v1/savings-goals",
        headers=headers,
        json={"name": "Books", "target_amount": "200.00"},
    ).json()

    assert (
        client.patch(
            f"/api/v1/savings-goals/{goal['id']}",
            headers=headers,
            json={"target_amount": None},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/savings-goals/{goal['id']}/contribute",
            headers=headers,
            json={"amount": "0"},
        ).status_code
        == 422
    )
