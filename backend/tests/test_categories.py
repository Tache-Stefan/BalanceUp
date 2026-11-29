from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.core.seed import DEFAULT_GLOBAL_CATEGORIES, seed_default_categories
from app.models.enums import CategoryType, UserRole
from app.models.finance import Category
from app.models.user import User


def _create_user(
    db: Session,
    *,
    email: str,
    is_active: bool = True,
) -> User:
    user = User(
        email=email,
        display_name="Category Test User",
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


def test_list_categories_requires_active_authenticated_user(
    client: TestClient, db_session: Session
) -> None:
    assert client.get("/api/v1/categories").status_code == 401

    inactive_user = _create_user(db_session, email="inactive-cat@example.com", is_active=False)
    res = client.get("/api/v1/categories", headers=_auth_headers(inactive_user))
    assert res.status_code == 403


def test_list_categories_returns_seeded_globals_and_filters_by_type(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="cat-globals@example.com")
    headers = _auth_headers(user)

    all_res = client.get("/api/v1/categories", headers=headers)
    assert all_res.status_code == 200
    all_categories = all_res.json()

    expected_names = {name for name, _ in DEFAULT_GLOBAL_CATEGORIES}
    returned_names = {item["name"] for item in all_categories}
    assert expected_names.issubset(returned_names)
    assert all(item["is_active"] is True for item in all_categories)

    income_res = client.get("/api/v1/categories?type=income", headers=headers)
    assert income_res.status_code == 200
    income_categories = income_res.json()
    assert len(income_categories) >= sum(
        1 for _, cat_type in DEFAULT_GLOBAL_CATEGORIES if cat_type == CategoryType.INCOME
    )
    assert all(item["type"] == "income" for item in income_categories)

    expense_res = client.get("/api/v1/categories?type=expense", headers=headers)
    assert expense_res.status_code == 200
    expense_categories = expense_res.json()
    assert len(expense_categories) >= sum(
        1 for _, cat_type in DEFAULT_GLOBAL_CATEGORIES if cat_type == CategoryType.EXPENSE
    )
    assert all(item["type"] == "expense" for item in expense_categories)


def test_list_categories_rejects_invalid_type_filter(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="cat-invalid-type@example.com")
    res = client.get("/api/v1/categories?type=transfer", headers=_auth_headers(user))
    assert res.status_code == 422


def test_list_categories_isolates_personal_and_hides_inactive_categories(
    client: TestClient, db_session: Session
) -> None:
    owner = _create_user(db_session, email="cat-owner@example.com")
    other_user = _create_user(db_session, email="cat-other@example.com")

    owner_active = Category(
        user_id=owner.id,
        name="Side Hustle",
        type=CategoryType.INCOME,
        is_active=True,
    )
    owner_inactive = Category(
        user_id=owner.id,
        name="Archived Personal",
        type=CategoryType.EXPENSE,
        is_active=False,
    )
    other_active = Category(
        user_id=other_user.id,
        name="Secret Other Category",
        type=CategoryType.EXPENSE,
        is_active=True,
    )
    global_inactive = Category(
        user_id=None,
        name="Deprecated Global",
        type=CategoryType.EXPENSE,
        is_active=False,
    )
    db_session.add_all([owner_active, owner_inactive, other_active, global_inactive])
    db_session.commit()

    res = client.get("/api/v1/categories", headers=_auth_headers(owner))
    assert res.status_code == 200
    items = res.json()
    names = {item["name"] for item in items}

    assert "Side Hustle" in names
    assert "Archived Personal" not in names
    assert "Secret Other Category" not in names
    assert "Deprecated Global" not in names

    # Global categories should appear before personal categories within the same type
    income_items = [item for item in items if item["type"] == "income"]
    assert income_items[-1]["name"] == "Side Hustle"
    assert income_items[-1]["user_id"] == owner.id
    assert all(item["user_id"] is None for item in income_items[:-1])


def test_seed_default_categories_is_idempotent(db_session: Session) -> None:
    initial_global_count = len(
        db_session.scalars(select(Category).where(Category.user_id.is_(None))).all()
    )
    assert initial_global_count >= len(DEFAULT_GLOBAL_CATEGORIES)

    inserted = seed_default_categories(db_session)
    assert inserted == 0

    after_global_count = len(
        db_session.scalars(select(Category).where(Category.user_id.is_(None))).all()
    )
    assert after_global_count == initial_global_count
