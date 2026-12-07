from datetime import UTC, datetime
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.content import Article
from app.models.enums import ArticleStatus, CategoryType, UserRole
from app.models.finance import Category, MonthlyBudget, SavingsGoal, Transaction
from app.models.user import User
from app.services.gamification_service import RECURRING_BUDGET_MONTH


def _create_user(
    db: Session,
    *,
    email: str,
    password: str = "Password123!",
    role: UserRole = UserRole.USER,
    is_active: bool = True,
) -> User:
    user = User(
        email=email,
        display_name="Account Test User",
        password_hash=hash_password(password),
        role=role,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _auth_headers(user: User) -> dict[str, str]:
    token = create_access_token(user_id=user.id, role=user.role)
    return {"Authorization": f"Bearer {token}"}


def test_account_endpoints_require_active_auth(client: TestClient, db_session: Session) -> None:
    assert client.patch("/api/v1/auth/me", json={"display_name": "Test"}).status_code == 401
    assert client.post("/api/v1/auth/change-password", json={}).status_code == 401
    assert client.request("DELETE", "/api/v1/auth/me", json={"password": "x"}).status_code == 401

    inactive = _create_user(db_session, email="inactive-acc@example.com", is_active=False)
    headers = _auth_headers(inactive)
    assert (
        client.patch(
            "/api/v1/auth/me", json={"display_name": "Updated"}, headers=headers
        ).status_code
        == 403
    )


def test_update_account_profile_and_change_password(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="profile-acc@example.com", password="OldPassword123!")
    headers = _auth_headers(user)

    # Validation rejects short name
    bad_name = client.patch(
        "/api/v1/auth/me",
        json={"display_name": "A"},
        headers=headers,
    )
    assert bad_name.status_code == 422

    # Valid update trims whitespace and persists
    update_res = client.patch(
        "/api/v1/auth/me",
        json={"display_name": "  Andra Updated  "},
        headers=headers,
    )
    assert update_res.status_code == 200
    assert update_res.json()["display_name"] == "Andra Updated"

    # Wrong current password rejected
    wrong_pw = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "WrongPassword!", "new_password": "NewPassword123!"},
        headers=headers,
    )
    assert wrong_pw.status_code == 400

    # Same password rejected
    same_pw = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "OldPassword123!", "new_password": "OldPassword123!"},
        headers=headers,
    )
    assert same_pw.status_code == 422

    # Valid password change succeeds and replaces credentials
    change_res = client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "OldPassword123!", "new_password": "NewPassword123!"},
        headers=headers,
    )
    assert change_res.status_code == 204

    old_login = client.post(
        "/api/v1/auth/login",
        json={"email": "profile-acc@example.com", "password": "OldPassword123!"},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "profile-acc@example.com", "password": "NewPassword123!"},
    )
    assert new_login.status_code == 200


def test_delete_account_deletes_standard_user_and_revokes_jwt(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="delete-clean@example.com", password="DeleteMe123!")
    headers = _auth_headers(user)

    personal_cat = Category(
        user_id=user.id,
        name="Personal Snacks",
        type=CategoryType.EXPENSE,
        is_active=True,
    )
    db_session.add(personal_cat)
    db_session.flush()

    db_session.add_all(
        [
            Transaction(
                user_id=user.id,
                category_id=personal_cat.id,
                amount=Decimal("25.00"),
                transaction_date=datetime.now(UTC).date(),
                description="Snack",
            ),
            MonthlyBudget(
                user_id=user.id,
                category_id=personal_cat.id,
                month=RECURRING_BUDGET_MONTH,
                limit_amount=Decimal("200.00"),
            ),
            SavingsGoal(
                user_id=user.id,
                name="Laptop",
                target_amount=Decimal("2000.00"),
                saved_amount=Decimal("100.00"),
            ),
        ]
    )
    db_session.commit()

    # Wrong password rejected
    bad_del = client.request(
        "DELETE",
        "/api/v1/auth/me",
        json={"password": "WrongPassword!"},
        headers=headers,
    )
    assert bad_del.status_code == 400

    # Correct password permanently deletes user and personal records
    del_res = client.request(
        "DELETE",
        "/api/v1/auth/me",
        json={"password": "DeleteMe123!"},
        headers=headers,
    )
    assert del_res.status_code == 200
    assert del_res.json()["status"] == "deleted"

    # Existing JWT is rejected immediately
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    assert db_session.get(User, user.id) is None


def test_delete_account_anonymizes_and_deactivates_when_restricted_links_exist(
    client: TestClient, db_session: Session
) -> None:
    moderator = _create_user(
        db_session,
        email="delete-mod@example.com",
        password="ModDelete123!",
        role=UserRole.MODERATOR,
    )
    headers = _auth_headers(moderator)

    article = Article(
        author_id=moderator.id,
        title="Budgeting Basics for Students",
        content="Keep your essentials below 50% of monthly income.",
        topic="Budgeting",
        reading_time_minutes=3,
        status=ArticleStatus.PUBLISHED,
        published_at=datetime.now(UTC),
    )
    db_session.add(article)
    db_session.commit()

    del_res = client.request(
        "DELETE",
        "/api/v1/auth/me",
        json={"password": "ModDelete123!"},
        headers=headers,
    )
    assert del_res.status_code == 200
    assert del_res.json()["status"] == "deactivated"

    # Existing JWT is immediately blocked (403 Inactive user account)
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 403

    db_session.expire_all()
    persisted = db_session.scalar(select(User).where(User.id == moderator.id))
    assert persisted is not None
    assert persisted.is_active is False
    assert persisted.email.startswith(f"deleted-{moderator.id}-")
    assert persisted.display_name == f"Deleted User #{moderator.id}"
