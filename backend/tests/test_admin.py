from datetime import date
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.enums import CategoryType, UserRole, VerificationStatus
from app.models.finance import Category, MonthlyBudget, Transaction
from app.models.user import ModeratorProfile, User


def _create_user(
    db: Session,
    *,
    email: str,
    display_name: str,
    role: UserRole = UserRole.USER,
    is_active: bool = True,
    streak: int = 0,
) -> tuple[User, dict[str, str]]:
    user = User(
        email=email,
        password_hash=hash_password("StrongPass123!"),
        display_name=display_name,
        role=role,
        is_active=is_active,
        current_streak_days=streak,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user_id=user.id, role=user.role)
    return user, {"Authorization": f"Bearer {token}"}


def test_admin_endpoints_reject_non_admins(
    client: TestClient,
    db_session: Session,
) -> None:
    _, user_headers = _create_user(
        db_session,
        email="student.admincheck@example.com",
        display_name="Student Check",
        role=UserRole.USER,
    )
    _, mod_headers = _create_user(
        db_session,
        email="mod.admincheck@example.com",
        display_name="Mod Check",
        role=UserRole.MODERATOR,
    )

    for headers in (user_headers, mod_headers):
        assert client.get("/api/v1/admin/stats", headers=headers).status_code == 403
        assert client.get("/api/v1/admin/users", headers=headers).status_code == 403
        assert client.get("/api/v1/admin/categories", headers=headers).status_code == 403
        assert client.get("/api/v1/admin/gamification-rules", headers=headers).status_code == 403
        assert client.get("/api/v1/admin/audit-log.csv", headers=headers).status_code == 403


def test_admin_user_management_and_moderator_verification(
    client: TestClient,
    db_session: Session,
) -> None:
    admin_user, admin_headers = _create_user(
        db_session,
        email="root.admin@example.com",
        display_name="Admin Root",
        role=UserRole.ADMIN,
    )
    student, _ = _create_user(
        db_session,
        email="maria.student@example.com",
        display_name="Maria Popescu",
        role=UserRole.USER,
        streak=5,
    )
    applicant, _ = _create_user(
        db_session,
        email="alex.advisor@example.com",
        display_name="Alex Advisor",
        role=UserRole.USER,
    )
    db_session.add(
        ModeratorProfile(
            user_id=applicant.id,
            accreditation_details="CFA Level II, License #12345",
            specialization="Student Budgeting",
            experience_years=4,
            verification_status=VerificationStatus.PENDING,
        )
    )
    db_session.commit()

    # Stats endpoint reflects accounts & pending moderators
    stats_resp = client.get("/api/v1/admin/stats", headers=admin_headers)
    assert stats_resp.status_code == 200
    stats = stats_resp.json()
    assert stats["total_users"] >= 3
    assert stats["pending_moderators_count"] >= 1
    assert stats["active_streaks_count"] >= 1

    # Search users by email
    search_resp = client.get("/api/v1/admin/users?search=maria.student", headers=admin_headers)
    assert search_resp.status_code == 200
    assert search_resp.json()["total"] == 1
    assert search_resp.json()["items"][0]["id"] == student.id

    # Suspend and reactivate student
    suspend_resp = client.patch(
        f"/api/v1/admin/users/{student.id}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert suspend_resp.status_code == 200
    assert suspend_resp.json()["is_active"] is False

    # Self-suspension or self-demotion is blocked
    assert (
        client.patch(
            f"/api/v1/admin/users/{admin_user.id}",
            headers=admin_headers,
            json={"is_active": False},
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/v1/admin/users/{admin_user.id}",
            headers=admin_headers,
            json={"role": "user"},
        ).status_code
        == 400
    )

    # Approve moderator accreditation request
    approve_resp = client.post(
        f"/api/v1/admin/users/{applicant.id}/moderator-verification",
        headers=admin_headers,
        json={"decision": "approved"},
    )
    assert approve_resp.status_code == 200
    approved_user = approve_resp.json()
    assert approved_user["role"] == "moderator"
    assert approved_user["moderator_profile"]["verification_status"] == "approved"
    assert approved_user["moderator_profile"]["verified_at"] is not None

    # CSV audit log export
    csv_resp = client.get("/api/v1/admin/audit-log.csv", headers=admin_headers)
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    assert "maria.student@example.com" in csv_resp.text


def test_admin_categories_and_gamification_rules(
    client: TestClient,
    db_session: Session,
) -> None:
    _, admin_headers = _create_user(
        db_session,
        email="rules.admin@example.com",
        display_name="Rules Admin",
        role=UserRole.ADMIN,
    )

    # Create global category
    create_cat = client.post(
        "/api/v1/admin/categories",
        headers=admin_headers,
        json={"name": "Pet Care", "type": "expense"},
    )
    assert create_cat.status_code == 201
    cat_id = create_cat.json()["id"]

    # Duplicate global category rejected with 409
    dup_cat = client.post(
        "/api/v1/admin/categories",
        headers=admin_headers,
        json={"name": "pet care", "type": "expense"},
    )
    assert dup_cat.status_code == 409

    # Rename & archive category
    patch_cat = client.patch(
        f"/api/v1/admin/categories/{cat_id}",
        headers=admin_headers,
        json={"name": "Pets & Supplies", "is_active": False},
    )
    assert patch_cat.status_code == 200
    assert patch_cat.json()["name"] == "Pets & Supplies"
    assert patch_cat.json()["is_active"] is False

    # Read and update gamification rules
    rules_resp = client.get("/api/v1/admin/gamification-rules", headers=admin_headers)
    assert rules_resp.status_code == 200
    assert rules_resp.json()["bronze_points"] > 0

    # Invalid tier order rejected with 422
    bad_rules = client.put(
        "/api/v1/admin/gamification-rules",
        headers=admin_headers,
        json={
            "monthly_budget_reward_points": 60,
            "weekly_challenge_reward_points": 25,
            "bronze_points": 300,
            "silver_points": 200,
            "gold_points": 600,
        },
    )
    assert bad_rules.status_code == 422

    # Valid update persists badge thresholds
    update_rules = client.put(
        "/api/v1/admin/gamification-rules",
        headers=admin_headers,
        json={
            "monthly_budget_reward_points": 60,
            "weekly_challenge_reward_points": 25,
            "bronze_points": 120,
            "silver_points": 350,
            "gold_points": 700,
        },
    )
    assert update_rules.status_code == 200
    updated = update_rules.json()
    assert updated["monthly_budget_reward_points"] == 60
    assert updated["weekly_challenge_reward_points"] == 25
    assert updated["bronze_points"] == 120
    assert updated["silver_points"] == 350
    assert updated["gold_points"] == 700

    # Restore defaults so module-level reward state stays at 50/20 for other tests
    client.put(
        "/api/v1/admin/gamification-rules",
        headers=admin_headers,
        json={
            "monthly_budget_reward_points": 50,
            "weekly_challenge_reward_points": 20,
            "bronze_points": 100,
            "silver_points": 300,
            "gold_points": 600,
        },
    )


def test_admin_category_archive_and_delete_reassigns_transactions_and_protects_other(
    client: TestClient,
    db_session: Session,
) -> None:
    _, admin_headers = _create_user(
        db_session,
        email="cat.admin@example.com",
        display_name="Category Admin",
        role=UserRole.ADMIN,
    )
    student, _ = _create_user(
        db_session,
        email="cat.student@example.com",
        display_name="Category Student",
        role=UserRole.USER,
    )

    other_expense = db_session.scalar(
        select(Category).where(
            Category.user_id.is_(None),
            Category.type == CategoryType.EXPENSE,
            Category.name == "Other Expense",
        )
    )
    other_income = db_session.scalar(
        select(Category).where(
            Category.user_id.is_(None),
            Category.type == CategoryType.INCOME,
            Category.name == "Other Income",
        )
    )
    assert other_expense is not None
    assert other_income is not None

    # Protected "Other" categories cannot be archived, renamed, or deleted
    assert (
        client.patch(
            f"/api/v1/admin/categories/{other_expense.id}",
            headers=admin_headers,
            json={"is_active": False},
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/v1/admin/categories/{other_expense.id}",
            headers=admin_headers,
            json={"name": "Misc"},
        ).status_code
        == 400
    )
    assert (
        client.delete(
            f"/api/v1/admin/categories/{other_expense.id}",
            headers=admin_headers,
        ).status_code
        == 400
    )
    assert (
        client.delete(
            f"/api/v1/admin/categories/{other_income.id}",
            headers=admin_headers,
        ).status_code
        == 400
    )

    # Create a custom global expense category and attach a user transaction
    exp_cat_resp = client.post(
        "/api/v1/admin/categories",
        headers=admin_headers,
        json={"name": "Campus Coffee", "type": "expense"},
    )
    assert exp_cat_resp.status_code == 201
    exp_cat_id = exp_cat_resp.json()["id"]

    exp_tx = Transaction(
        user_id=student.id,
        category_id=exp_cat_id,
        amount=Decimal("24.50"),
        transaction_date=date(2026, 12, 10),
        description="Latte",
    )
    db_session.add(exp_tx)
    db_session.commit()

    # Archiving moves the transaction to Other Expense
    archive_resp = client.patch(
        f"/api/v1/admin/categories/{exp_cat_id}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert archive_resp.status_code == 200
    assert archive_resp.json()["is_active"] is False

    db_session.refresh(exp_tx)
    assert exp_tx.category_id == other_expense.id

    # Create a custom global income category and attach a transaction + budget
    inc_cat_resp = client.post(
        "/api/v1/admin/categories",
        headers=admin_headers,
        json={"name": "Tutoring", "type": "income"},
    )
    assert inc_cat_resp.status_code == 201
    inc_cat_id = inc_cat_resp.json()["id"]

    inc_tx = Transaction(
        user_id=student.id,
        category_id=inc_cat_id,
        amount=Decimal("150.00"),
        transaction_date=date(2026, 12, 11),
        description="Math tutoring",
    )
    inc_budget = MonthlyBudget(
        user_id=student.id,
        category_id=inc_cat_id,
        month=date(2026, 12, 1),
        limit_amount=Decimal("500.00"),
    )
    db_session.add_all([inc_tx, inc_budget])
    db_session.commit()

    # Deleting moves the transaction to Other Income and removes the category
    delete_resp = client.delete(
        f"/api/v1/admin/categories/{inc_cat_id}",
        headers=admin_headers,
    )
    assert delete_resp.status_code == 204

    db_session.refresh(inc_tx)
    assert inc_tx.category_id == other_income.id
    assert db_session.get(Category, inc_cat_id) is None
