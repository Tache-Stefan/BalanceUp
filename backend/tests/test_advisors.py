from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.consultation import ConsultationRequest
from app.models.enums import ConsultationStatus, UserRole, VerificationStatus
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
    plan_duration_value: int = 3,
    plan_duration_unit: str = "months",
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
        plan_duration_value=plan_duration_value,
        plan_duration_unit=plan_duration_unit,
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


def test_single_active_plan_snapshot_history_and_expiration(
    client: TestClient,
    db_session: Session,
) -> None:
    admin, _ = _create_user(
        db_session,
        email="admin.hist@example.com",
        display_name="Admin Hist",
        role=UserRole.ADMIN,
    )
    student, student_headers = _create_user(
        db_session,
        email="student.hist@example.com",
        display_name="Ioana T.",
    )
    advisor_one, advisor_one_headers = _create_verified_advisor(
        db_session,
        admin=admin,
        email="alex.hist@example.com",
        display_name="Alex Popescu",
        plan_title="45-Day Cash Flow Reset",
        price=Decimal("110.00"),
        plan_duration_value=45,
        plan_duration_unit="days",
    )
    advisor_two, _ = _create_verified_advisor(
        db_session,
        admin=admin,
        email="elena.hist@example.com",
        display_name="Elena Dumitru",
        plan_title="2-Month Buffer Plan",
        price=Decimal("150.00"),
        plan_duration_value=2,
        plan_duration_unit="months",
    )

    # Empty enrollment state initially
    initial_plans = client.get("/api/v1/advisors/my-plans", headers=student_headers)
    assert initial_plans.status_code == 200
    assert initial_plans.json()["active_enrollment"] is None
    assert initial_plans.json()["history"] == []

    # Enroll in Advisor One's 45-day plan
    buy_one = client.post(
        f"/api/v1/advisors/{advisor_one.id}/purchase",
        headers=student_headers,
        json={"message": "Focus on cutting food delivery expenses."},
    )
    assert buy_one.status_code == 201
    buy_one_data = buy_one.json()
    assert buy_one_data["duration_value"] == 45
    assert buy_one_data["duration_unit"] == "days"
    starts_at = datetime.fromisoformat(buy_one_data["starts_at"])
    ends_at = datetime.fromisoformat(buy_one_data["ends_at"])
    assert (ends_at - starts_at).days == 45

    # Single active plan rule blocks buying from Advisor Two while Advisor One's plan is active
    blocked_second = client.post(
        f"/api/v1/advisors/{advisor_two.id}/purchase",
        headers=student_headers,
    )
    assert blocked_second.status_code == 409

    # Advisor One updates their plan title/price/duration; existing student's snapshot stays intact
    update_resp = client.put(
        "/api/v1/advisors/me",
        headers=advisor_one_headers,
        json={
            "bio": "Updated bio with new coaching format for students.",
            "plan_title": "Brand New 6-Month VIP Plan",
            "consultation_price": 299,
            "plan_duration_value": 6,
            "plan_duration_unit": "months",
            "plan_highlights": ["VIP coaching"],
            "is_listed": True,
        },
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["profile"]["plan_duration_value"] == 6
    assert update_resp.json()["profile"]["plan_duration_unit"] == "months"

    my_plans = client.get("/api/v1/advisors/my-plans", headers=student_headers)
    assert my_plans.status_code == 200
    active = my_plans.json()["active_enrollment"]
    assert active is not None
    assert active["advisor_id"] == advisor_one.id
    assert active["plan_title"] == "45-Day Cash Flow Reset"
    assert active["price"] == 110.0
    assert active["duration_value"] == 45
    assert active["duration_unit"] == "days"
    assert active["user_message"] == "Focus on cutting food delivery expenses."
    assert active["payment"]["status"] == "succeeded"

    # Simulate period expiration
    consultation = db_session.get(ConsultationRequest, buy_one_data["consultation_id"])
    assert consultation is not None
    consultation.ends_at = datetime.now(UTC) - timedelta(hours=2)
    db_session.commit()

    # Fetching plans transitions expired plan into completed history and clears active slot
    after_expiry = client.get("/api/v1/advisors/my-plans", headers=student_headers)
    assert after_expiry.status_code == 200
    assert after_expiry.json()["active_enrollment"] is None
    assert len(after_expiry.json()["history"]) == 1
    expired_entry = after_expiry.json()["history"][0]
    assert expired_entry["consultation_id"] == buy_one_data["consultation_id"]
    assert expired_entry["status"] == ConsultationStatus.COMPLETED.value
    assert expired_entry["is_active"] is False

    # Student can now enroll in Advisor Two's plan
    buy_two = client.post(
        f"/api/v1/advisors/{advisor_two.id}/purchase",
        headers=student_headers,
    )
    assert buy_two.status_code == 201
    assert buy_two.json()["duration_value"] == 2
    assert buy_two.json()["duration_unit"] == "months"

    final_plans = client.get("/api/v1/advisors/my-plans", headers=student_headers).json()
    assert final_plans["active_enrollment"]["advisor_id"] == advisor_two.id
    assert len(final_plans["history"]) == 1
    assert final_plans["history"][0]["advisor_id"] == advisor_one.id


def test_moderator_duration_validation_rejects_excessive_months(
    client: TestClient,
    db_session: Session,
) -> None:
    admin, _ = _create_user(
        db_session,
        email="admin.dur@example.com",
        display_name="Admin Dur",
        role=UserRole.ADMIN,
    )
    _, advisor_headers = _create_verified_advisor(
        db_session,
        admin=admin,
        email="alex.dur@example.com",
        display_name="Alex Dur",
    )

    bad_resp = client.put(
        "/api/v1/advisors/me",
        headers=advisor_headers,
        json={
            "bio": "Valid bio with enough characters for validation.",
            "plan_title": "Too Long Plan",
            "consultation_price": 100,
            "plan_duration_value": 61,
            "plan_duration_unit": "months",
            "plan_highlights": ["Budget review"],
            "is_listed": True,
        },
    )
    assert bad_resp.status_code == 422


def test_user_advisor_application_with_attachments_and_admin_review(
    client: TestClient,
    db_session: Session,
) -> None:
    applicant, applicant_headers = _create_user(
        db_session,
        email="applicant.advisor@example.com",
        display_name="Applicant Ana",
        role=UserRole.USER,
    )
    _, admin_headers = _create_user(
        db_session,
        email="reviewer.admin@example.com",
        display_name="Reviewer Admin",
        role=UserRole.ADMIN,
    )

    # Initially no application exists
    initial = client.get("/api/v1/advisors/application", headers=applicant_headers)
    assert initial.status_code == 200
    assert initial.json() is None

    # Unsupported extension is rejected with 422
    bad_ext = client.post(
        "/api/v1/advisors/application",
        headers=applicant_headers,
        data={
            "accreditation_details": "Certified Financial Planner with 4 years of coaching.",
        },
        files=[("attachments", ("malware.exe", b"MZ...", "application/octet-stream"))],
    )
    assert bad_ext.status_code == 422

    # Valid submission with two attachments
    submit_resp = client.post(
        "/api/v1/advisors/application",
        headers=applicant_headers,
        data={
            "accreditation_details": "CFP certified, 4 years mentoring university students.",
            "specialization": "Student Budgeting & Savings",
            "experience_years": "4",
        },
        files=[
            ("attachments", ("cfp-certificate.pdf", b"%PDF-1.4 fake pdf", "application/pdf")),
            ("attachments", ("resume.txt", b"Resume content here", "text/plain")),
        ],
    )
    assert submit_resp.status_code == 201
    app_data = submit_resp.json()
    assert app_data["verification_status"] == "pending"
    assert app_data["specialization"] == "Student Budgeting & Savings"
    assert app_data["experience_years"] == 4
    assert len(app_data["attachments"]) == 2
    att_id = app_data["attachments"][0]["id"]

    # Duplicate submission while pending is blocked with 409
    dup_resp = client.post(
        "/api/v1/advisors/application",
        headers=applicant_headers,
        data={"accreditation_details": "Trying to submit twice while still pending."},
    )
    assert dup_resp.status_code == 409

    # Admin sees pending applicant with attachment metadata
    pending_users = client.get(
        "/api/v1/admin/users?verification_status=pending",
        headers=admin_headers,
    )
    assert pending_users.status_code == 200
    matching = [u for u in pending_users.json()["items"] if u["id"] == applicant.id]
    assert len(matching) == 1
    assert len(matching[0]["moderator_profile"]["attachments"]) == 2

    # Regular user cannot download admin attachment endpoint
    assert (
        client.get(
            f"/api/v1/admin/users/{applicant.id}/advisor-attachments/{att_id}",
            headers=applicant_headers,
        ).status_code
        == 403
    )

    # Admin downloads attachment bytes
    dl_resp = client.get(
        f"/api/v1/admin/users/{applicant.id}/advisor-attachments/{att_id}",
        headers=admin_headers,
    )
    assert dl_resp.status_code == 200
    assert dl_resp.content == b"%PDF-1.4 fake pdf"
    assert "application/pdf" in dl_resp.headers["content-type"]

    # Admin rejects -> applicant can resubmit -> admin approves & grants moderator role
    reject_resp = client.post(
        f"/api/v1/admin/users/{applicant.id}/moderator-verification",
        headers=admin_headers,
        json={"decision": "rejected"},
    )
    assert reject_resp.status_code == 200
    assert reject_resp.json()["moderator_profile"]["verification_status"] == "rejected"

    resubmit_resp = client.post(
        "/api/v1/advisors/application",
        headers=applicant_headers,
        data={
            "accreditation_details": "Updated CFP license #98765 with full diploma attached.",
            "specialization": "Emergency Funds",
            "experience_years": "5",
        },
        files=[("attachments", ("diploma.pdf", b"%PDF-1.4 updated", "application/pdf"))],
    )
    assert resubmit_resp.status_code == 201
    assert resubmit_resp.json()["verification_status"] == "pending"
    assert len(resubmit_resp.json()["attachments"]) == 1

    approve_resp = client.post(
        f"/api/v1/admin/users/{applicant.id}/moderator-verification",
        headers=admin_headers,
        json={"decision": "approved"},
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["role"] == "moderator"
    assert approve_resp.json()["moderator_profile"]["verification_status"] == "approved"
