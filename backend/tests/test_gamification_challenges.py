from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.enums import CategoryType, ChallengeStatus, PointsReason, UserRole
from app.models.finance import Category, Transaction
from app.models.gamification import Challenge, PointsLedger, UserChallenge
from app.models.user import User
from app.services.gamification_service import (
    award_points,
    evaluate_and_award_badges,
    evaluate_user_challenges,
    get_user_total_points,
    record_daily_activity,
)


def _create_user(
    db: Session,
    *,
    email: str,
    role: UserRole = UserRole.USER,
    is_active: bool = True,
    streak_days: int = 0,
    last_activity_date: date | None = None,
) -> User:
    user = User(
        email=email,
        display_name=f"Test {role.value.title()}",
        password_hash=hash_password("password123"),
        role=role,
        is_active=is_active,
        current_streak_days=streak_days,
        last_activity_date=last_activity_date,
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


def test_gamification_endpoints_require_authentication(client: TestClient) -> None:
    assert client.get("/api/v1/gamification/overview").status_code == 401
    assert client.get("/api/v1/challenges").status_code == 401
    assert client.post("/api/v1/challenges", json={}).status_code == 401
    assert client.post("/api/v1/challenges/1/join").status_code == 401
    assert client.get("/api/v1/gamification/badges").status_code == 401
    assert client.get("/api/v1/gamification/points").status_code == 401


def test_create_challenge_rbac_and_validation(client: TestClient, db_session: Session) -> None:
    regular_user = _create_user(db_session, email="regular-gamif@example.com", role=UserRole.USER)
    moderator = _create_user(db_session, email="mod-gamif@example.com", role=UserRole.MODERATOR)

    food_cat = _get_global_category(db_session, "Food Delivery & Dining", CategoryType.EXPENSE)
    salary_cat = _get_global_category(db_session, "Salary", CategoryType.INCOME)

    today = datetime.now(UTC).date()
    valid_payload = {
        "title": "7 Days Without Food Delivery",
        "description": "Cook at home and keep food delivery spending at 0 RON for 7 days.",
        "category_id": food_cat.id,
        "max_amount": "0.00",
        "duration_days": 7,
        "available_from": str(today - timedelta(days=1)),
        "available_until": str(today + timedelta(days=30)),
        "points_reward": 20,
    }

    # Regular users cannot create challenges (403)
    forbidden_res = client.post(
        "/api/v1/challenges",
        json=valid_payload,
        headers=_auth_headers(regular_user),
    )
    assert forbidden_res.status_code == 403

    # Moderator creates challenge successfully (201)
    created_res = client.post(
        "/api/v1/challenges",
        json=valid_payload,
        headers=_auth_headers(moderator),
    )
    assert created_res.status_code == 201
    created = created_res.json()
    assert created["title"] == "7 Days Without Food Delivery"
    assert created["category_id"] == food_cat.id
    assert created["category_name"] == "Food Delivery & Dining"
    assert created["filter_tag"] == "weekly"
    assert created["points_reward"] == 20

    # Income category is rejected (400)
    income_res = client.post(
        "/api/v1/challenges",
        json={**valid_payload, "title": "Invalid Income Quest", "category_id": salary_cat.id},
        headers=_auth_headers(moderator),
    )
    assert income_res.status_code == 400

    # Invalid date range is rejected (422)
    bad_dates_res = client.post(
        "/api/v1/challenges",
        json={
            **valid_payload,
            "available_from": str(today + timedelta(days=10)),
            "available_until": str(today),
        },
        headers=_auth_headers(moderator),
    )
    assert bad_dates_res.status_code == 422


def test_list_filter_join_and_duplicate_join_conflict(
    client: TestClient, db_session: Session
) -> None:
    moderator = _create_user(db_session, email="mod-catalog@example.com", role=UserRole.MODERATOR)
    user = _create_user(db_session, email="user-catalog@example.com", role=UserRole.USER)
    shopping_cat = _get_global_category(db_session, "Shopping", CategoryType.EXPENSE)
    today = datetime.now(UTC).date()

    weekly_ch = Challenge(
        created_by=moderator.id,
        title="Zero-Impulse Week",
        description="Limit shopping expenses to 0 RON for 7 days.",
        category_id=shopping_cat.id,
        max_amount=Decimal("0.00"),
        duration_days=7,
        available_from=today - timedelta(days=1),
        available_until=today + timedelta(days=14),
        points_reward=20,
        is_active=True,
    )
    monthly_ch = Challenge(
        created_by=moderator.id,
        title="Mindful Shopping Month",
        description="Keep shopping under 300 RON for 30 days.",
        category_id=shopping_cat.id,
        max_amount=Decimal("300.00"),
        duration_days=30,
        available_from=today - timedelta(days=1),
        available_until=today + timedelta(days=30),
        points_reward=40,
        is_active=True,
    )
    budgeting_ch = Challenge(
        created_by=moderator.id,
        title="Budget Guardian",
        description="Keep all expenses under 1500 RON for 30 days.",
        category_id=None,
        max_amount=Decimal("1500.00"),
        duration_days=30,
        available_from=today - timedelta(days=1),
        available_until=today + timedelta(days=30),
        points_reward=50,
        is_active=True,
    )
    expired_ch = Challenge(
        created_by=moderator.id,
        title="Expired Old Quest",
        description="No longer available.",
        category_id=None,
        max_amount=Decimal("100.00"),
        duration_days=7,
        available_from=today - timedelta(days=30),
        available_until=today - timedelta(days=5),
        points_reward=20,
        is_active=True,
    )
    db_session.add_all([weekly_ch, monthly_ch, budgeting_ch, expired_ch])
    db_session.commit()

    headers = _auth_headers(user)
    all_res = client.get("/api/v1/challenges", headers=headers)
    assert all_res.status_code == 200
    titles = {item["title"] for item in all_res.json()}
    assert {"Zero-Impulse Week", "Mindful Shopping Month", "Budget Guardian"}.issubset(titles)
    assert "Expired Old Quest" not in titles

    weekly_res = client.get("/api/v1/challenges?filter=weekly", headers=headers)
    assert weekly_res.status_code == 200
    assert all(item["filter_tag"] == "weekly" for item in weekly_res.json())
    assert any(item["id"] == weekly_ch.id for item in weekly_res.json())

    monthly_res = client.get("/api/v1/challenges?filter=monthly", headers=headers)
    assert monthly_res.status_code == 200
    assert all(item["filter_tag"] == "monthly" for item in monthly_res.json())
    assert any(item["id"] == monthly_ch.id for item in monthly_res.json())

    budgeting_res = client.get("/api/v1/challenges?filter=budgeting", headers=headers)
    assert budgeting_res.status_code == 200
    assert all(item["filter_tag"] == "budgeting" for item in budgeting_res.json())
    assert any(item["id"] == budgeting_ch.id for item in budgeting_res.json())

    # Join weekly challenge -> 201
    join_res = client.post(f"/api/v1/challenges/{weekly_ch.id}/join", headers=headers)
    assert join_res.status_code == 201
    joined = join_res.json()
    assert joined["challenge_id"] == weekly_ch.id
    assert joined["status"] == "active"
    assert Decimal(joined["spent_amount"]) == Decimal("0.00")

    # Duplicate join -> 409 Conflict
    dup_res = client.post(f"/api/v1/challenges/{weekly_ch.id}/join", headers=headers)
    assert dup_res.status_code == 409

    # Expired challenge -> 400
    expired_join = client.post(f"/api/v1/challenges/{expired_ch.id}/join", headers=headers)
    assert expired_join.status_code == 400

    # Non-existent challenge -> 404
    missing_join = client.post("/api/v1/challenges/999999999/join", headers=headers)
    assert missing_join.status_code == 404


def test_challenge_failure_on_transaction_and_completion_with_idempotent_points(
    client: TestClient, db_session: Session
) -> None:
    moderator = _create_user(db_session, email="mod-eval@example.com", role=UserRole.MODERATOR)
    user = _create_user(db_session, email="user-eval@example.com", role=UserRole.USER)
    food_cat = _get_global_category(db_session, "Food Delivery & Dining", CategoryType.EXPENSE)
    groceries_cat = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)

    now = datetime.now(UTC)
    today = now.date()

    fail_challenge = Challenge(
        created_by=moderator.id,
        title="No Food Delivery 7d",
        category_id=food_cat.id,
        max_amount=Decimal("0.00"),
        duration_days=7,
        available_from=today - timedelta(days=5),
        available_until=today + timedelta(days=5),
        points_reward=30,
        is_active=True,
    )
    pass_challenge = Challenge(
        created_by=moderator.id,
        title="Grocery Cap 500",
        category_id=groceries_cat.id,
        max_amount=Decimal("500.00"),
        duration_days=7,
        available_from=today - timedelta(days=20),
        available_until=today + timedelta(days=5),
        points_reward=100,
        is_active=True,
    )
    db_session.add_all([fail_challenge, pass_challenge])
    db_session.flush()

    uc_fail = UserChallenge(
        user_id=user.id,
        challenge_id=fail_challenge.id,
        started_at=now - timedelta(days=2),
        ends_at=now + timedelta(days=5),
        status=ChallengeStatus.ACTIVE,
    )
    uc_pass = UserChallenge(
        user_id=user.id,
        challenge_id=pass_challenge.id,
        started_at=now - timedelta(days=8),
        ends_at=now - timedelta(days=1),
        status=ChallengeStatus.ACTIVE,
    )
    db_session.add_all([uc_fail, uc_pass])
    db_session.add(
        Transaction(
            user_id=user.id,
            category_id=groceries_cat.id,
            amount=Decimal("200.00"),
            transaction_date=(now - timedelta(days=4)).date(),
            description="Weekly groceries",
        )
    )
    db_session.commit()

    # Logging a food delivery expense via the transactions API triggers record_daily_activity,
    # which immediately evaluates active challenges: uc_fail -> failed, uc_pass -> completed!
    tx_res = client.post(
        "/api/v1/transactions",
        json={
            "category_id": food_cat.id,
            "amount": "45.00",
            "transaction_date": str(today),
            "description": "Pizza order",
        },
        headers=_auth_headers(user),
    )
    assert tx_res.status_code == 201

    db_session.refresh(uc_fail)
    db_session.refresh(uc_pass)
    assert uc_fail.status == ChallengeStatus.FAILED
    assert uc_fail.finished_at is not None
    assert uc_pass.status == ChallengeStatus.COMPLETED
    assert uc_pass.finished_at is not None

    # Points awarded once for uc_pass (100 pts), zero for uc_fail
    assert get_user_total_points(db_session, user.id) == 100

    # Calling award_points again for the same user_challenge_id is idempotent
    duplicate_entry = award_points(
        db_session,
        user_id=user.id,
        points_delta=100,
        reason=PointsReason.CHALLENGE_COMPLETED,
        user_challenge_id=uc_pass.id,
        note="Duplicate attempt",
    )
    assert duplicate_entry is None
    assert get_user_total_points(db_session, user.id) == 100

    # Re-running evaluate_user_challenges does not change points
    assert evaluate_user_challenges(db_session, user, now_utc=now) == []

    # Badges automatically unlocked: Novice Saver (100 pts) & First Quest Complete (1 challenge)
    badges_res = client.get("/api/v1/gamification/badges", headers=_auth_headers(user))
    assert badges_res.status_code == 200
    unlocked_names = {b["name"] for b in badges_res.json() if b["is_unlocked"]}
    assert "Novice Saver" in unlocked_names
    assert "First Quest Complete" in unlocked_names
    assert "Budget Master" not in unlocked_names

    # Points history endpoint
    points_res = client.get("/api/v1/gamification/points", headers=_auth_headers(user))
    assert points_res.status_code == 200
    points_body = points_res.json()
    assert points_body["total_points"] == 100
    assert len(points_body["entries"]) == 1
    assert points_body["entries"][0]["reason"] == "challenge_completed"


def test_streak_badge_unlocks_immediately_and_overview_payload(
    client: TestClient, db_session: Session
) -> None:
    yesterday = datetime.now(UTC).date() - timedelta(days=1)
    user = _create_user(
        db_session,
        email="streak-badge@example.com",
        streak_days=6,
        last_activity_date=yesterday,
    )

    # Recording activity today advances streak to 7 and unlocks 7-Day Streak immediately
    record_daily_activity(db_session, user, activity_date=datetime.now(UTC).date())
    db_session.commit()

    overview_res = client.get("/api/v1/gamification/overview", headers=_auth_headers(user))
    assert overview_res.status_code == 200
    overview = overview_res.json()

    assert overview["current_streak_days"] == 7
    assert overview["total_points"] == 0
    assert overview["next_badge_milestone"]["badge_name"] == "Novice Saver"
    assert overview["next_badge_milestone"]["target_points"] == 100
    assert overview["next_badge_milestone"]["points_to_go"] == 100
    assert overview["monthly_routine"]["reward_points"] == 50

    unlocked = {b["name"] for b in overview["badges"] if b["is_unlocked"]}
    assert "7-Day Streak" in unlocked
    assert "30-Day Streak" not in unlocked

    # Awarding 600 points unlocks all points badges
    award_points(
        db_session,
        user_id=user.id,
        points_delta=600,
        reason=PointsReason.ADMIN_ADJUSTMENT,
        note="Milestone test",
    )
    evaluate_and_award_badges(db_session, user)
    db_session.commit()

    overview_after = client.get("/api/v1/gamification/overview", headers=_auth_headers(user)).json()
    assert overview_after["total_points"] == 600
    assert overview_after["next_badge_milestone"]["points_to_go"] == 0
    assert overview_after["next_badge_milestone"]["progress_percentage"] == 100.0
    unlocked_after = {b["name"] for b in overview_after["badges"] if b["is_unlocked"]}
    assert {"Novice Saver", "Budget Master", "Financial Guru", "7-Day Streak"}.issubset(
        unlocked_after
    )
    ledger_count = db_session.scalars(
        select(PointsLedger).where(PointsLedger.user_id == user.id)
    ).all()
    assert len(ledger_count) == 1


def test_moderator_challenges_management_overview_detail_edit_end_and_delete(
    client: TestClient, db_session: Session
) -> None:
    moderator = _create_user(db_session, email="mod-manage@example.com", role=UserRole.MODERATOR)
    other_moderator = _create_user(
        db_session, email="mod-other@example.com", role=UserRole.MODERATOR
    )
    student_a = _create_user(db_session, email="student-a@example.com", role=UserRole.USER)
    student_b = _create_user(db_session, email="student-b@example.com", role=UserRole.USER)
    food_cat = _get_global_category(db_session, "Food Delivery & Dining", CategoryType.EXPENSE)
    shopping_cat = _get_global_category(db_session, "Shopping", CategoryType.EXPENSE)

    now = datetime.now(UTC)
    today = now.date()

    # Regular user cannot access moderator management endpoints
    assert (
        client.get("/api/v1/challenges/manage", headers=_auth_headers(student_a)).status_code == 403
    )

    active_ch = Challenge(
        created_by=moderator.id,
        title="7 Days Without Food Delivery",
        description="No food delivery expenses for 7 days.",
        category_id=food_cat.id,
        max_amount=Decimal("0.00"),
        duration_days=7,
        available_from=today - timedelta(days=2),
        available_until=today + timedelta(days=5),
        points_reward=20,
        is_active=True,
    )
    upcoming_ch = Challenge(
        created_by=moderator.id,
        title="No Coffee Shop Week",
        description="Upcoming budgeting habit quest.",
        category_id=None,
        max_amount=Decimal("0.00"),
        duration_days=7,
        available_from=today + timedelta(days=5),
        available_until=today + timedelta(days=12),
        points_reward=20,
        is_active=True,
    )
    completed_ch = Challenge(
        created_by=moderator.id,
        title="Budget Guardian",
        description="Stay under budget.",
        category_id=None,
        max_amount=Decimal("1000.00"),
        duration_days=30,
        available_from=today - timedelta(days=35),
        available_until=today - timedelta(days=5),
        points_reward=50,
        is_active=False,
    )
    other_mod_ch = Challenge(
        created_by=other_moderator.id,
        title="Other Moderator Challenge",
        description="Should not appear in moderator's list.",
        category_id=shopping_cat.id,
        max_amount=Decimal("0.00"),
        duration_days=7,
        available_from=today,
        available_until=today + timedelta(days=7),
        points_reward=20,
        is_active=True,
    )
    db_session.add_all([active_ch, upcoming_ch, completed_ch, other_mod_ch])
    db_session.flush()

    db_session.add_all(
        [
            UserChallenge(
                user_id=student_a.id,
                challenge_id=active_ch.id,
                started_at=now - timedelta(days=1),
                ends_at=now + timedelta(days=6),
                status=ChallengeStatus.ACTIVE,
            ),
            UserChallenge(
                user_id=student_b.id,
                challenge_id=active_ch.id,
                started_at=now - timedelta(days=1),
                ends_at=now + timedelta(days=6),
                status=ChallengeStatus.FAILED,
                finished_at=now - timedelta(hours=2),
            ),
            UserChallenge(
                user_id=student_a.id,
                challenge_id=completed_ch.id,
                started_at=now - timedelta(days=34),
                ends_at=now - timedelta(days=4),
                status=ChallengeStatus.COMPLETED,
                finished_at=now - timedelta(days=4),
            ),
        ]
    )
    db_session.commit()

    mod_headers = _auth_headers(moderator)

    # Management overview returns KPIs and only moderator's own challenges
    overview_res = client.get("/api/v1/challenges/manage", headers=mod_headers)
    assert overview_res.status_code == 200
    body = overview_res.json()
    summary = body["summary"]
    assert summary["active_challenges_count"] == 1
    assert summary["total_participants_count"] == 2
    assert summary["new_participants_this_week"] == 2
    assert summary["completion_rate"] == 50  # 1 completed, 1 failed
    assert summary["all_count"] == 3
    assert summary["active_count"] == 1
    assert summary["upcoming_count"] == 1
    assert summary["completed_count"] == 1

    returned_titles = [item["title"] for item in body["challenges"]]
    assert "Other Moderator Challenge" not in returned_titles
    assert returned_titles == [
        "7 Days Without Food Delivery",
        "No Coffee Shop Week",
        "Budget Guardian",
    ]
    assert body["challenges"][0]["on_track_count"] == 1
    assert body["challenges"][0]["failed_count"] == 1
    assert len(body["challenges"][0]["participant_previews"]) == 2

    # Status filter works
    upcoming_only = client.get("/api/v1/challenges/manage?status=upcoming", headers=mod_headers)
    assert upcoming_only.status_code == 200
    assert [c["title"] for c in upcoming_only.json()["challenges"]] == ["No Coffee Shop Week"]

    # Detail view shows individual participants
    detail_res = client.get(f"/api/v1/challenges/{active_ch.id}/manage", headers=mod_headers)
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["id"] == active_ch.id
    assert len(detail["participants"]) == 2

    # Other moderator cannot view/edit/end/delete someone else's challenge (403)
    other_headers = _auth_headers(other_moderator)
    assert (
        client.get(f"/api/v1/challenges/{active_ch.id}/manage", headers=other_headers).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/challenges/{active_ch.id}",
            json={"title": "Hijacked Title"},
            headers=other_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(f"/api/v1/challenges/{active_ch.id}/end", headers=other_headers).status_code
        == 403
    )
    assert (
        client.delete(f"/api/v1/challenges/{upcoming_ch.id}", headers=other_headers).status_code
        == 403
    )

    # Edit challenge succeeds
    edit_res = client.patch(
        f"/api/v1/challenges/{upcoming_ch.id}",
        json={
            "title": "No Coffee Shop Week v2",
            "category_id": shopping_cat.id,
            "duration_days": 10,
            "points_reward": 35,
        },
        headers=mod_headers,
    )
    assert edit_res.status_code == 200
    edited = edit_res.json()
    assert edited["title"] == "No Coffee Shop Week v2"
    assert edited["category_name"] == "Shopping"
    assert edited["duration_days"] == 10
    assert edited["points_reward"] == 35

    # End active challenge early settles on-track participant as completed & awards points
    end_res = client.post(f"/api/v1/challenges/{active_ch.id}/end", headers=mod_headers)
    assert end_res.status_code == 200
    ended = end_res.json()
    assert ended["status"] == "completed"
    assert ended["is_active"] is False
    assert ended["completed_count"] == 1
    assert ended["failed_count"] == 1
    assert ended["on_track_count"] == 0
    assert get_user_total_points(db_session, student_a.id) == 20

    # Deleting a challenge with participants fails with 409 Conflict
    conflict_del = client.delete(f"/api/v1/challenges/{active_ch.id}", headers=mod_headers)
    assert conflict_del.status_code == 409

    # Deleting a challenge with zero participants succeeds with 204
    ok_del = client.delete(f"/api/v1/challenges/{upcoming_ch.id}", headers=mod_headers)
    assert ok_del.status_code == 204
    assert db_session.get(Challenge, upcoming_ch.id) is None


def test_challenge_reevaluated_on_transaction_update_and_delete(
    client: TestClient, db_session: Session
) -> None:
    moderator = _create_user(db_session, email="mod-reeval@example.com", role=UserRole.MODERATOR)
    user = _create_user(db_session, email="user-reeval@example.com", role=UserRole.USER)
    food_cat = _get_global_category(db_session, "Food Delivery & Dining", CategoryType.EXPENSE)
    groceries_cat = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)

    now = datetime.now(UTC)
    today = now.date()

    active_challenge = Challenge(
        created_by=moderator.id,
        title="No Food Delivery 7d Reeval",
        category_id=food_cat.id,
        max_amount=Decimal("0.00"),
        duration_days=7,
        available_from=today - timedelta(days=5),
        available_until=today + timedelta(days=5),
        points_reward=25,
        is_active=True,
    )
    ended_challenge = Challenge(
        created_by=moderator.id,
        title="Ended Cap 100 Reeval",
        category_id=groceries_cat.id,
        max_amount=Decimal("100.00"),
        duration_days=5,
        available_from=today - timedelta(days=10),
        available_until=today + timedelta(days=5),
        points_reward=40,
        is_active=True,
    )
    db_session.add_all([active_challenge, ended_challenge])
    db_session.flush()

    uc_active = UserChallenge(
        user_id=user.id,
        challenge_id=active_challenge.id,
        started_at=now - timedelta(days=2),
        ends_at=now + timedelta(days=5),
        status=ChallengeStatus.ACTIVE,
    )
    uc_ended = UserChallenge(
        user_id=user.id,
        challenge_id=ended_challenge.id,
        started_at=now - timedelta(days=6),
        ends_at=now - timedelta(days=1),
        status=ChallengeStatus.ACTIVE,
    )
    db_session.add_all([uc_active, uc_ended])
    db_session.commit()

    headers = _auth_headers(user)

    # 1. Create a violating Food Delivery transaction -> uc_active fails immediately
    food_tx = client.post(
        "/api/v1/transactions",
        json={
            "category_id": food_cat.id,
            "amount": "35.00",
            "transaction_date": str(today),
            "description": "Wrongly categorized groceries",
        },
        headers=headers,
    )
    assert food_tx.status_code == 201
    food_tx_id = food_tx.json()["id"]

    db_session.refresh(uc_active)
    assert uc_active.status == ChallengeStatus.FAILED
    assert uc_active.finished_at is not None

    # 2. Updating the transaction to Groceries (under limit) re-evaluates uc_active -> ACTIVE
    patch_res = client.patch(
        f"/api/v1/transactions/{food_tx_id}",
        json={"category_id": groceries_cat.id},
        headers=headers,
    )
    assert patch_res.status_code == 200
    db_session.refresh(uc_active)
    assert uc_active.status == ChallengeStatus.ACTIVE
    assert uc_active.finished_at is None

    # 3. Updating back to Food Delivery makes it FAILED again; deleting it restores ACTIVE
    assert (
        client.patch(
            f"/api/v1/transactions/{food_tx_id}",
            json={"category_id": food_cat.id},
            headers=headers,
        ).status_code
        == 200
    )
    db_session.refresh(uc_active)
    assert uc_active.status == ChallengeStatus.FAILED

    delete_res = client.delete(f"/api/v1/transactions/{food_tx_id}", headers=headers)
    assert delete_res.status_code == 204
    db_session.refresh(uc_active)
    assert uc_active.status == ChallengeStatus.ACTIVE
    assert uc_active.finished_at is None

    # 4. Ended challenge: completed with +40 pts; editing a tx inside window reverses points
    ended_tx = client.post(
        "/api/v1/transactions",
        json={
            "category_id": groceries_cat.id,
            "amount": "80.00",
            "transaction_date": str((now - timedelta(days=3)).date()),
            "description": "Within cap",
        },
        headers=headers,
    )
    assert ended_tx.status_code == 201
    ended_tx_id = ended_tx.json()["id"]

    db_session.refresh(uc_ended)
    assert uc_ended.status == ChallengeStatus.COMPLETED
    assert get_user_total_points(db_session, user.id) == 40

    # Increase amount to 150 (> 100) -> transitions COMPLETED -> FAILED and reverses 40 pts
    assert (
        client.patch(
            f"/api/v1/transactions/{ended_tx_id}",
            json={"amount": "150.00"},
            headers=headers,
        ).status_code
        == 200
    )
    db_session.refresh(uc_ended)
    assert uc_ended.status == ChallengeStatus.FAILED
    assert get_user_total_points(db_session, user.id) == 0

    # Delete that transaction -> FAILED -> COMPLETED and restores +40 pts
    assert client.delete(f"/api/v1/transactions/{ended_tx_id}", headers=headers).status_code == 204
    db_session.refresh(uc_ended)
    assert uc_ended.status == ChallengeStatus.COMPLETED
    assert get_user_total_points(db_session, user.id) == 40
