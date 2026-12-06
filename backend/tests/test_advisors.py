from datetime import UTC, datetime
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.enums import UserRole, VerificationStatus
from app.models.user import ModeratorProfile, User


def _create_user(
    db: Session,
    *,
    email: str,
    display_name: str,
    role: UserRole = UserRole.USER,
) -> tuple[User, dict[str, str]]:
    user = User(
        email=email,
        password_hash=hash_password("StrongPass123!"),
        display_name=display_name,
        role=role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user_id=user.id, role=user.role)
    return user, {"Authorization": f"Bearer {token}"}


def _create_verified_advisor(
    db: Session,
    *,
    admin: User,
    email: str,
    display_name: str,
    plan_title: str = "3-Month Student Starter Plan",
    price: Decimal = Decimal("99.00"),
    specialization: str = "Student Budgeting & Cost Cutting",
    is_listed: bool = True,
    verification_status: VerificationStatus = VerificationStatus.APPROVED,
) -> tuple[User, dict[str, str]]:
    advisor, headers = _create_user(
        db,
        email=email,
        display_name=display_name,
        role=UserRole.MODERATOR,
    )
    profile = ModeratorProfile(
        user_id=advisor.id,
        headline="Certified Financial Planner & Budgeting Coach",
        specialization=specialization,
        experience_years=4,
        bio="Helping students build calm, sustainable monthly budgets.",
        education="B.Sc. in Finance & Banking (ASE Bucharest).",
        accreditation_details="Certified Financial Planner (CFP).",
        methodology="Zero-based budgeting and weekly habit reviews.",
        plan_title=plan_title,
        plan_highlights=[
            "Personalized monthly budget architecture",
            "Weekly impulse-spending checklist",
            "Complete habit tracker action plan",
        ],
        consultation_price=price,
        consultation_duration_min=45,
        is_listed=is_listed,
        verification_status=verification_status,
        verified_by=admin.id if verification_status == VerificationStatus.APPROVED else None,
        verified_at=(
            datetime.now(UTC) if verification_status == VerificationStatus.APPROVED else None
        ),
    )
    db.add(profile)
    db.commit()
    return advisor, headers


def test_marketplace_lists_only_approved_and_listed_advisors_and_supports_search(
    client: TestClient,
    db_session: Session,
) -> None:
    admin, _ = _create_user(
        db_session,
        email="admin.adv@example.com",
        display_name="Admin Adv",
        role=UserRole.ADMIN,
    )
    _, student_headers = _create_user(
        db_session,
        email="student.adv@example.com",
        display_name="Maria",
    )

    listed_advisor, _ = _create_verified_advisor(
        db_session,
        admin=admin,
        email="alex.listed@example.com",
        display_name="Alex Popescu",
        plan_title="3-Month Student Starter Plan",
        specialization="Student Budgeting & Cost Cutting",
        is_listed=True,
    )
    hidden_advisor, _ = _create_verified_advisor(
        db_session,
        admin=admin,
        email="hidden.adv@example.com",
        display_name="Hidden Advisor",
        is_listed=False,
    )
    pending_advisor, _ = _create_verified_advisor(
        db_session,
        admin=admin,
        email="pending.adv@example.com",
        display_name="Pending Advisor",
        verification_status=VerificationStatus.PENDING,
    )

    response = client.get("/api/v1/advisors", headers=student_headers)
    assert response.status_code == 200
    payload = response.json()
    advisor_ids = {item["user_id"] for item in payload["advisors"]}

    assert listed_advisor.id in advisor_ids
    assert hidden_advisor.id not in advisor_ids
    assert pending_advisor.id not in advisor_ids

    alex = next(item for item in payload["advisors"] if item["user_id"] == listed_advisor.id)
    assert alex["is_verified"] is True
    assert alex["is_client"] is False
    # Contact details stay masked before plan purchase
    assert alex["advisor_contact"] is None

    search_resp = client.get("/api/v1/advisors?search=Starter%20Plan", headers=student_headers)
    assert search_resp.status_code == 200
    search_ids = {item["user_id"] for item in search_resp.json()["advisors"]}
    assert listed_advisor.id in search_ids


def test_mock_purchase_unlocks_contact_and_client_only_reviews_and_moderator_reply(
    client: TestClient,
    db_session: Session,
) -> None:
    admin, _ = _create_user(
        db_session,
        email="admin.flow@example.com",
        display_name="Admin Flow",
        role=UserRole.ADMIN,
    )
    student, student_headers = _create_user(
        db_session,
        email="andrei.flow@example.com",
        display_name="Andrei M.",
    )
    advisor, advisor_headers = _create_verified_advisor(
        db_session,
        admin=admin,
        email="alex.flow@example.com",
        display_name="Alex Popescu",
    )
    _, other_mod_headers = _create_verified_advisor(
        db_session,
        admin=admin,
        email="elena.flow@example.com",
        display_name="Elena Dumitru",
    )

    # Non-client cannot review
    blocked_review = client.post(
        f"/api/v1/advisors/{advisor.id}/reviews",
        headers=student_headers,
        json={"rating": 5.0, "comment": "Trying to review before purchasing."},
    )
    assert blocked_review.status_code == 403

    # Self-purchase is blocked
    self_buy = client.post(f"/api/v1/advisors/{advisor.id}/purchase", headers=advisor_headers)
    assert self_buy.status_code == 409

    # Student completes mocked purchase
    buy_resp = client.post(
        f"/api/v1/advisors/{advisor.id}/purchase",
        headers=student_headers,
        json={"message": "Ready to build my 3-month budget!"},
    )
    assert buy_resp.status_code == 201
    buy_data = buy_resp.json()
    assert buy_data["provider"] == "mock_stripe"
    assert buy_data["payment_status"] == "succeeded"
    assert buy_data["consultation_status"] == "confirmed"
    assert buy_data["advisor_contact"] == advisor.email

    # Duplicate purchase returns 409
    dup_resp = client.post(f"/api/v1/advisors/{advisor.id}/purchase", headers=student_headers)
    assert dup_resp.status_code == 409

    # Marketplace now marks student as client and exposes advisor contact
    market_resp = client.get("/api/v1/advisors", headers=student_headers)
    alex = next(item for item in market_resp.json()["advisors"] if item["user_id"] == advisor.id)
    assert alex["is_client"] is True
    assert alex["advisor_contact"] == advisor.email
    assert alex["active_mentees_count"] == 1

    # Client can now leave a review
    review_resp = client.post(
        f"/api/v1/advisors/{advisor.id}/reviews",
        headers=student_headers,
        json={"rating": 5.0, "comment": "Super clear plan that cut my delivery spending!"},
    )
    assert review_resp.status_code == 200
    review_data = review_resp.json()
    assert review_data["student_id"] == student.id
    assert review_data["rating"] == 5.0

    # Another moderator cannot reply to Alex's review
    forbidden_reply = client.post(
        f"/api/v1/advisors/reviews/{review_data['id']}/reply",
        headers=other_mod_headers,
        json={"reply": "Unauthorized reply attempt."},
    )
    assert forbidden_reply.status_code == 403

    # Owning moderator replies to the review
    reply_resp = client.post(
        f"/api/v1/advisors/reviews/{review_data['id']}/reply",
        headers=advisor_headers,
        json={"reply": "Thank you Andrei! Proud of your progress."},
    )
    assert reply_resp.status_code == 200
    assert reply_resp.json()["advisor_reply"] == "Thank you Andrei! Proud of your progress."


def test_moderator_dashboard_and_profile_update_rbac(
    client: TestClient,
    db_session: Session,
) -> None:
    admin, _ = _create_user(
        db_session,
        email="admin.mod@example.com",
        display_name="Admin Mod",
        role=UserRole.ADMIN,
    )
    _, student_headers = _create_user(
        db_session,
        email="student.mod@example.com",
        display_name="Student Mod",
    )
    advisor, advisor_headers = _create_verified_advisor(
        db_session,
        admin=admin,
        email="alex.mod@example.com",
        display_name="Alex Mod",
    )

    # Students cannot access moderator dashboard or update advisor profile
    assert client.get("/api/v1/advisors/me", headers=student_headers).status_code == 403
    assert (
        client.put(
            "/api/v1/advisors/me",
            headers=student_headers,
            json={
                "bio": "Trying to bypass role checks for advisor profile.",
                "plan_title": "Blocked Plan",
                "consultation_price": 100,
                "plan_highlights": ["Item 1"],
                "is_listed": True,
            },
        ).status_code
        == 403
    )

    # Moderator reads dashboard
    dash_resp = client.get("/api/v1/advisors/me", headers=advisor_headers)
    assert dash_resp.status_code == 200
    assert dash_resp.json()["has_profile"] is True
    assert dash_resp.json()["profile"]["user_id"] == advisor.id

    # Moderator updates profile, pricing, highlights, and hides listing
    update_resp = client.put(
        "/api/v1/advisors/me",
        headers=advisor_headers,
        json={
            "bio": "B.Sc. Finance, CFP, updated cash flow coaching for students.",
            "plan_title": "Updated 3-Month Plan",
            "consultation_price": 115,
            "plan_highlights": [
                "Custom monthly architecture",
                "Weekly check-in sheet",
                "Savings milestones",
            ],
            "is_listed": False,
        },
    )
    assert update_resp.status_code == 200
    updated_profile = update_resp.json()["profile"]
    assert updated_profile["plan_title"] == "Updated 3-Month Plan"
    assert updated_profile["consultation_price"] == 115.0
    assert updated_profile["is_listed"] is False
    assert len(updated_profile["plan_highlights"]) == 3

    # Unlisted advisor disappears from student marketplace
    market_resp = client.get("/api/v1/advisors", headers=student_headers)
    assert advisor.id not in {item["user_id"] for item in market_resp.json()["advisors"]}
