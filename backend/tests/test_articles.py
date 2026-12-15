from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.enums import UserRole
from app.models.user import User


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


def test_moderator_article_lifecycle_and_user_visibility(
    client: TestClient,
    db_session: Session,
) -> None:
    _, mod_headers = _create_user(
        db_session,
        email="mod.articles@example.com",
        display_name="Advisor Elena",
        role=UserRole.MODERATOR,
    )
    _, user_headers = _create_user(
        db_session,
        email="student.articles@example.com",
        display_name="Student Maria",
        role=UserRole.USER,
    )

    # Moderator creates a draft article (reading time is calculated automatically)
    create_resp = client.post(
        "/api/v1/articles",
        headers=mod_headers,
        json={
            "title": "5 Practical Ways to Cut Down on Food Delivery",
            "topic": "Student Life",
            "content": (
                "## Cook Once, Eat Twice\n\n"
                "Batch cooking two staples on Sunday cuts impulse delivery orders in half.\n\n"
                "> Actionable Habit: Track delivery fees for one week."
            ),
            "status": "draft",
        },
    )
    assert create_resp.status_code == 201
    draft = create_resp.json()
    article_id = draft["id"]
    assert draft["status"] == "draft"
    assert draft["published_at"] is None
    assert draft["author_name"] == "Advisor Elena"
    assert draft["reading_time_minutes"] == 1
    assert "Batch cooking" in draft["excerpt"]

    # Regular user cannot see the draft in list or detail
    user_list = client.get("/api/v1/articles", headers=user_headers)
    assert user_list.status_code == 200
    assert all(item["id"] != article_id for item in user_list.json()["items"])
    assert user_list.json()["draft_count"] == 0

    user_detail = client.get(f"/api/v1/articles/{article_id}", headers=user_headers)
    assert user_detail.status_code == 404

    # Moderator sees own draft in list & counts
    mod_list = client.get("/api/v1/articles?status=draft", headers=mod_headers)
    assert mod_list.status_code == 200
    assert mod_list.json()["draft_count"] >= 1
    assert any(item["id"] == article_id for item in mod_list.json()["items"])

    # Moderator edits title and expands content; reading time recalculates automatically
    long_content = " ".join(["save"] * 450)
    update_resp = client.patch(
        f"/api/v1/articles/{article_id}",
        headers=mod_headers,
        json={
            "title": "5 Smart Ways to Cut Down on Food Delivery",
            "content": long_content,
        },
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["title"] == "5 Smart Ways to Cut Down on Food Delivery"
    assert update_resp.json()["reading_time_minutes"] == 5

    pub_resp = client.post(f"/api/v1/articles/{article_id}/publish", headers=mod_headers)
    assert pub_resp.status_code == 200
    assert pub_resp.json()["status"] == "published"
    assert pub_resp.json()["published_at"] is not None

    # Regular user can now read and filter it by topic and search query
    filtered = client.get(
        "/api/v1/articles?topic=Student%20Life&search=Food%20Delivery",
        headers=user_headers,
    )
    assert filtered.status_code == 200
    assert any(item["id"] == article_id for item in filtered.json()["items"])

    read_resp = client.get(f"/api/v1/articles/{article_id}", headers=user_headers)
    assert read_resp.status_code == 200
    assert read_resp.json()["id"] == article_id

    # Moderator withdraws back to draft
    withdraw_resp = client.post(f"/api/v1/articles/{article_id}/withdraw", headers=mod_headers)
    assert withdraw_resp.status_code == 200
    assert withdraw_resp.json()["status"] == "draft"
    assert withdraw_resp.json()["published_at"] is None

    assert client.get(f"/api/v1/articles/{article_id}", headers=user_headers).status_code == 404

    # Moderator deletes the article
    delete_resp = client.delete(f"/api/v1/articles/{article_id}", headers=mod_headers)
    assert delete_resp.status_code == 204
    assert client.get(f"/api/v1/articles/{article_id}", headers=mod_headers).status_code == 404


def test_article_rbac_and_ownership_restrictions(
    client: TestClient,
    db_session: Session,
) -> None:
    _, user_headers = _create_user(
        db_session,
        email="regular.rbac@example.com",
        display_name="Regular User",
        role=UserRole.USER,
    )
    _, mod1_headers = _create_user(
        db_session,
        email="mod1.rbac@example.com",
        display_name="Moderator One",
        role=UserRole.MODERATOR,
    )
    _, mod2_headers = _create_user(
        db_session,
        email="mod2.rbac@example.com",
        display_name="Moderator Two",
        role=UserRole.MODERATOR,
    )
    _, admin_headers = _create_user(
        db_session,
        email="admin.rbac@example.com",
        display_name="Platform Admin",
        role=UserRole.ADMIN,
    )

    payload = {
        "title": "Emergency Fund Basics for Students",
        "topic": "Saving",
        "content": "Start with 100 RON per month and keep it in a separate savings bucket.",
        "status": "draft",
    }

    # Regular user cannot create articles
    assert client.post("/api/v1/articles", headers=user_headers, json=payload).status_code == 403

    # Moderator 1 creates a draft
    created = client.post("/api/v1/articles", headers=mod1_headers, json=payload).json()
    article_id = created["id"]

    # Moderator 2 cannot view draft, edit, publish, or delete Moderator 1's article
    assert client.get(f"/api/v1/articles/{article_id}", headers=mod2_headers).status_code == 404
    assert (
        client.patch(
            f"/api/v1/articles/{article_id}",
            headers=mod2_headers,
            json={"title": "Hijacked Title"},
        ).status_code
        == 403
    )
    assert (
        client.post(f"/api/v1/articles/{article_id}/publish", headers=mod2_headers).status_code
        == 403
    )
    assert client.delete(f"/api/v1/articles/{article_id}", headers=mod2_headers).status_code == 403

    # Regular user cannot mutate
    assert (
        client.patch(
            f"/api/v1/articles/{article_id}",
            headers=user_headers,
            json={"title": "Nope"},
        ).status_code
        == 403
    )

    # Admin can view, publish, and delete Moderator 1's article
    assert client.get(f"/api/v1/articles/{article_id}", headers=admin_headers).status_code == 200
    assert (
        client.post(f"/api/v1/articles/{article_id}/publish", headers=admin_headers).status_code
        == 200
    )
    assert client.delete(f"/api/v1/articles/{article_id}", headers=admin_headers).status_code == 204


def test_article_reading_time_is_computed_from_words_and_characters(
    client: TestClient,
    db_session: Session,
) -> None:
    _, mod_headers = _create_user(
        db_session,
        email="mod.readtime@example.com",
        display_name="Advisor Reading",
        role=UserRole.MODERATOR,
    )

    # Even if a client sends reading_time_minutes manually, it is ignored in favor of content length
    short_resp = client.post(
        "/api/v1/articles",
        headers=mod_headers,
        json={
            "title": "Quick Tip",
            "topic": "Basics",
            "reading_time_minutes": 42,
            "content": "Track every expense daily for a week to spot hidden leaks.",
            "status": "draft",
        },
    )
    assert short_resp.status_code == 201
    assert short_resp.json()["reading_time_minutes"] == 1

    # Character-heavy content (2500 non-whitespace chars across few words) -> ceil(2500 / 500) = 5
    char_heavy_resp = client.post(
        "/api/v1/articles",
        headers=mod_headers,
        json={
            "title": "Character Heavy Guide",
            "topic": "Budgeting",
            "content": " ".join(["a" * 250] * 10),
            "status": "draft",
        },
    )
    assert char_heavy_resp.status_code == 201
    assert char_heavy_resp.json()["reading_time_minutes"] == 5
