from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.enums import CategoryType, UserRole
from app.models.finance import Category, Transaction
from app.models.user import User
from app.services.csv_import_service import (
    MAX_CSV_FILE_SIZE_BYTES,
    InvalidCsvFileError,
    compute_revolut_fingerprint,
    decode_csv_bytes,
    detect_csv_delimiter,
    parse_decimal_value,
    parse_revolut_date,
)

REVOLUT_HEADER = (
    "Type,Product,Started Date,Completed Date," "Description,Amount,Fee,Currency,State,Balance"
)


def _revolut_row(
    *,
    tx_type: str = "Card Payment",
    product: str = "Current",
    started: str,
    completed: str = "",
    description: str,
    amount: str,
    fee: str = "0.00",
    currency: str = "RON",
    state: str = "COMPLETED",
    balance: str = "100.00",
    sep: str = ",",
) -> str:
    return sep.join(
        [
            tx_type,
            product,
            started,
            completed,
            description,
            amount,
            fee,
            currency,
            state,
            balance,
        ]
    )


def _create_user(db: Session, *, email: str, is_active: bool = True) -> User:
    user = User(
        email=email,
        display_name="CSV Test User",
        password_hash=hash_password("password123"),
        role=UserRole.USER,
        is_active=is_active,
        current_streak_days=0,
        last_activity_date=None,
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


def _upload_csv(
    client: TestClient,
    *,
    headers: dict[str, str],
    content: str | bytes,
    filename: str = "revolut.csv",
):
    raw = content.encode("utf-8") if isinstance(content, str) else content
    return client.post(
        "/api/v1/transactions/import/preview",
        headers=headers,
        files={"file": (filename, raw, "text/csv")},
    )


# ---------------------------------------------------------------------------
# Pure Unit Tests (Parser, Delimiter, Encoding, Fingerprinting)
# ---------------------------------------------------------------------------


def test_decode_csv_bytes_handles_bom_cp1250_and_limits() -> None:
    utf8_bom = "\ufeffType,Amount\nCard Payment,-10.00\n".encode("utf-8")
    assert decode_csv_bytes(utf8_bom).startswith("Type,Amount")

    cp1250_bytes = "Type,Description\nCard Payment,Cămin A1\n".encode("cp1250")
    assert "Cămin A1" in decode_csv_bytes(cp1250_bytes)

    with pytest.raises(InvalidCsvFileError, match="empty"):
        decode_csv_bytes(b"")

    with pytest.raises(InvalidCsvFileError, match="5 MB"):
        decode_csv_bytes(b"a" * (MAX_CSV_FILE_SIZE_BYTES + 1))


def test_detect_csv_delimiter_supports_comma_semicolon_and_tab() -> None:
    assert detect_csv_delimiter("Type,Product,Amount\n") == ","
    assert detect_csv_delimiter("Type;Product;Amount\n") == ";"
    assert detect_csv_delimiter("Type\tProduct\tAmount\n") == "\t"


def test_parse_decimal_value_supports_standard_and_european_formats() -> None:
    assert parse_decimal_value("-142.50") == Decimal("-142.50")
    assert parse_decimal_value("1.234,56") == Decimal("1234.56")
    assert parse_decimal_value("-45,50") == Decimal("-45.50")
    assert parse_decimal_value("2,500.00") == Decimal("2500.00")

    with pytest.raises(ValueError):
        parse_decimal_value("not-a-number")


def test_parse_revolut_date_supports_common_formats() -> None:
    assert parse_revolut_date("2025-05-04 12:38:32") == date(2025, 5, 4)
    assert parse_revolut_date("2025-05-04") == date(2025, 5, 4)
    assert parse_revolut_date("04.05.2025 12:38:32") == date(2025, 5, 4)
    assert parse_revolut_date("04/05/2025") == date(2025, 5, 4)

    with pytest.raises(ValueError):
        parse_revolut_date("invalid-date")


def test_revolut_fingerprint_is_deterministic_and_distinguishes_same_day_transfers() -> None:
    fp1 = compute_revolut_fingerprint(
        revolut_type="Transfer",
        started_timestamp="2024-05-09 11:48:08",
        raw_amount=Decimal("4.00"),
        fee=Decimal("0.00"),
        currency="RON",
        description="Transfer from MARIA POPESCU",
        balance="12.18",
    )
    fp1_same = compute_revolut_fingerprint(
        revolut_type="transfer",
        started_timestamp="2024-05-09 11:48:08",
        raw_amount=Decimal("4"),
        fee=Decimal("0"),
        currency="ron",
        description="  Transfer   from maria popescu ",
        balance="12.18",
    )
    fp2_later_same_day = compute_revolut_fingerprint(
        revolut_type="Transfer",
        started_timestamp="2024-05-09 11:49:30",
        raw_amount=Decimal("4.00"),
        fee=Decimal("0.00"),
        currency="RON",
        description="Transfer from MARIA POPESCU",
        balance="16.18",
    )

    assert fp1.startswith("rev:")
    assert fp1 == fp1_same
    assert fp1 != fp2_later_same_day


# ---------------------------------------------------------------------------
# Preview Endpoint Integration Tests
# ---------------------------------------------------------------------------


def test_csv_import_endpoints_require_active_authenticated_user(
    client: TestClient, db_session: Session
) -> None:
    assert (
        client.post(
            "/api/v1/transactions/import/preview",
            files={"file": ("revolut.csv", b"Type\n", "text/csv")},
        ).status_code
        == 401
    )
    assert client.post("/api/v1/transactions/import/confirm", json={"rows": []}).status_code == 401

    inactive_user = _create_user(db_session, email="inactive-csv@example.com", is_active=False)
    res = _upload_csv(client, headers=_auth_headers(inactive_user), content=f"{REVOLUT_HEADER}\n")
    assert res.status_code == 403


def test_preview_rejects_invalid_extension_empty_file_and_missing_headers(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="bad-csv@example.com")
    headers = _auth_headers(user)

    bad_ext = _upload_csv(client, headers=headers, content="a,b\n1,2\n", filename="statement.xlsx")
    assert bad_ext.status_code == 400
    assert ".csv" in bad_ext.json()["detail"]

    empty = _upload_csv(client, headers=headers, content=b"")
    assert empty.status_code == 400

    wrong_headers = _upload_csv(
        client,
        headers=headers,
        content="Date,Note,Value\n2026-01-01,X,5\n",
    )
    assert wrong_headers.status_code == 400
    assert "Revolut" in wrong_headers.json()["detail"]


def test_preview_filters_non_ron_and_non_completed_and_maps_fees_and_categories(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="revolut-preview@example.com")
    csv_content = "\n".join(
        [
            REVOLUT_HEADER,
            # Non-RON rows (skipped)
            _revolut_row(
                tx_type="Exchange",
                started="2025-12-27 13:05:23",
                completed="2025-12-27 13:05:23",
                description="Exchanged to EUR",
                amount="597.87",
                fee="5.98",
                currency="EUR",
                balance="591.89",
            ),
            _revolut_row(
                started="2026-09-17 13:01:09",
                completed="2026-09-17 17:31:42",
                description="Five Guys",
                amount="-35.40",
                currency="GBP",
                balance="482.48",
            ),
            # Reverted RON row (skipped)
            _revolut_row(
                started="2026-02-28 17:43:03",
                description="Audible",
                amount="-6.85",
                fee="0.07",
                state="REVERTED",
                balance="",
            ),
            # Valid RON expense (Carrefour -> Groceries)
            _revolut_row(
                started="2024-11-08 19:07:11",
                completed="2024-11-09 07:33:30",
                description="Carrefour",
                amount="-78.58",
                balance="59.59",
            ),
            # Valid RON expense with fee (Steam -> Entertainment, amount = 8.28 + 0.08 = 8.36)
            _revolut_row(
                started="2024-05-04 12:38:32",
                completed="2024-05-07 15:32:47",
                description="Steam",
                amount="-8.28",
                fee="0.08",
                balance="320.23",
            ),
            # Valid RON expense with diacritics (CFR Călători -> Transportation)
            _revolut_row(
                started="2024-05-04 10:32:41",
                completed="2024-05-07 18:34:36",
                description="CFR Călători",
                amount="-309.45",
                balance="10.78",
            ),
            # Valid RON income (Reward -> Gifts)
            _revolut_row(
                tx_type="Reward",
                started="2023-12-08 08:11:43",
                completed="2023-12-08 08:11:43",
                description="Reward",
                amount="25.00",
                balance="40.31",
            ),
            # Malformed RON row (zero amount)
            _revolut_row(
                started="2024-05-05 10:00:00",
                completed="2024-05-05 10:00:00",
                description="Zero Test",
                amount="0.00",
                balance="10.00",
            ),
        ]
    )

    res = _upload_csv(client, headers=_auth_headers(user), content=csv_content)
    assert res.status_code == 200
    data = res.json()

    assert data["source_format"] == "revolut"
    assert data["currency"] == "RON"
    assert data["total_rows_read"] == 8
    assert data["skipped_non_ron_count"] == 2
    assert data["skipped_non_completed_count"] == 1
    assert data["valid_count"] == 4
    assert data["duplicate_count"] == 0
    assert data["error_count"] == 1
    assert len(data["rows"]) == 5

    carrefour, steam, cfr, reward, zero_row = data["rows"]

    assert carrefour["transaction_date"] == "2024-11-08"
    assert carrefour["type"] == "expense"
    assert Decimal(carrefour["amount"]) == Decimal("78.58")
    assert carrefour["suggested_category_name"] == "Groceries"
    assert carrefour["is_duplicate"] is False

    assert steam["type"] == "expense"
    assert Decimal(steam["amount"]) == Decimal("8.36")
    assert Decimal(steam["fee"]) == Decimal("0.08")
    assert steam["suggested_category_name"] == "Entertainment"

    assert cfr["description"] == "CFR Călători"
    assert cfr["suggested_category_name"] == "Transportation"

    assert reward["type"] == "income"
    assert Decimal(reward["amount"]) == Decimal("25.00")
    assert reward["suggested_category_name"] == "Gifts"

    assert len(zero_row["errors"]) == 1
    assert "non-zero" in zero_row["errors"][0]


def test_preview_supports_semicolon_delimiter_and_bom(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="semicolon-csv@example.com")
    semicolon_header = REVOLUT_HEADER.replace(",", ";")
    semicolon_row = _revolut_row(
        started="2025-03-04 11:33:09",
        completed="2025-03-06 05:33:29",
        description="LUCA",
        amount="-9,50",
        fee="0,00",
        balance="20,50",
        sep=";",
    )
    semicolon_csv = f"\ufeff{semicolon_header}\n{semicolon_row}\n"

    res = _upload_csv(client, headers=_auth_headers(user), content=semicolon_csv)
    assert res.status_code == 200
    data = res.json()
    assert data["valid_count"] == 1
    row = data["rows"][0]
    assert Decimal(row["amount"]) == Decimal("9.50")
    assert row["suggested_category_name"] == "Food Delivery & Dining"


def test_preview_detects_in_file_manual_and_prior_import_duplicates_with_user_isolation(
    client: TestClient, db_session: Session
) -> None:
    user_a = _create_user(db_session, email="dedup-a@example.com")
    user_b = _create_user(db_session, email="dedup-b@example.com")
    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)

    # 1. Existing manual transaction for user_a (matches date, type, amount, normalized desc)
    manual_tx = Transaction(
        user_id=user_a.id,
        category_id=groceries.id,
        amount=Decimal("15.98"),
        transaction_date=date(2023, 12, 6),
        description="mega image",
        imported_from_csv=False,
        external_reference_id=None,
    )
    db_session.add(manual_tx)

    # 2. Existing imported transaction for user_a
    imported_fp = compute_revolut_fingerprint(
        revolut_type="Card Payment",
        started_timestamp="2023-12-07 11:15:35",
        raw_amount=Decimal("-10.59"),
        fee=Decimal("0.00"),
        currency="RON",
        description="Carrefour",
        balance="15.31",
    )
    db_session.add(
        Transaction(
            user_id=user_a.id,
            category_id=groceries.id,
            amount=Decimal("10.59"),
            transaction_date=date(2023, 12, 7),
            description="Carrefour",
            imported_from_csv=True,
            external_reference_id=imported_fp,
        )
    )
    db_session.commit()

    transfer_one = _revolut_row(
        tx_type="Transfer",
        started="2024-05-09 11:48:08",
        completed="2024-05-09 11:48:08",
        description="Transfer from MARIA POPESCU",
        amount="4.00",
        balance="12.18",
    )
    transfer_two = _revolut_row(
        tx_type="Transfer",
        started="2024-05-09 11:49:30",
        completed="2024-05-09 11:49:30",
        description="Transfer from MARIA POPESCU",
        amount="4.00",
        balance="16.18",
    )
    csv_content = "\n".join(
        [
            REVOLUT_HEADER,
            # Matches manual_tx
            _revolut_row(
                started="2023-12-06 11:51:33",
                completed="2023-12-07 06:53:38",
                description="Mega Image",
                amount="-15.98",
                balance="25.90",
            ),
            # Matches prior CSV import
            _revolut_row(
                started="2023-12-07 11:15:35",
                completed="2023-12-08 06:46:04",
                description="Carrefour",
                amount="-10.59",
                balance="15.31",
            ),
            # Two genuine same-day transfers at different timestamps (NOT duplicates)
            transfer_one,
            transfer_two,
            # Exact duplicate of transfer_one inside the same file
            transfer_one,
        ]
    )

    res_a = _upload_csv(client, headers=_auth_headers(user_a), content=csv_content)
    assert res_a.status_code == 200
    data_a = res_a.json()
    assert data_a["valid_count"] == 2
    assert data_a["duplicate_count"] == 3

    reasons = [(row["is_duplicate"], row["duplicate_reason"]) for row in data_a["rows"]]
    assert reasons == [
        (True, "existing_transaction"),
        (True, "existing_import"),
        (False, None),
        (False, None),
        (True, "duplicate_in_file"),
    ]

    # User B uploading the same file should ONLY see the intra-file duplicate
    res_b = _upload_csv(client, headers=_auth_headers(user_b), content=csv_content)
    assert res_b.status_code == 200
    data_b = res_b.json()
    assert data_b["valid_count"] == 4
    assert data_b["duplicate_count"] == 1


# ---------------------------------------------------------------------------
# Confirm Endpoint Integration Tests
# ---------------------------------------------------------------------------


def test_confirm_imports_transactions_updates_streak_once_and_is_idempotent(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="confirm-csv@example.com")
    headers = _auth_headers(user, timezone="Europe/Bucharest")

    csv_content = "\n".join(
        [
            REVOLUT_HEADER,
            _revolut_row(
                started="2026-11-08 19:07:11",
                completed="2026-11-09 07:33:30",
                description="Lidl",
                amount="-25.72",
                balance="104.75",
            ),
            _revolut_row(
                tx_type="Transfer",
                started="2026-11-07 13:11:14",
                completed="2026-11-07 13:11:14",
                description="Transfer from MARIA POPESCU",
                amount="50.00",
                balance="130.47",
            ),
        ]
    )

    preview_res = _upload_csv(client, headers=headers, content=csv_content)
    assert preview_res.status_code == 200
    preview_rows = preview_res.json()["rows"]

    confirm_payload = {
        "rows": [
            {
                "category_id": row["suggested_category_id"],
                "amount": row["amount"],
                "transaction_date": row["transaction_date"],
                "description": row["description"],
                "external_reference_id": row["external_reference_id"],
            }
            for row in preview_rows
        ]
    }

    confirm_res = client.post(
        "/api/v1/transactions/import/confirm",
        headers=headers,
        json=confirm_payload,
    )
    assert confirm_res.status_code == 201
    confirm_data = confirm_res.json()
    assert confirm_data["imported_count"] == 2
    assert confirm_data["skipped_duplicate_count"] == 0
    assert len(confirm_data["transactions"]) == 2
    assert all(tx["imported_from_csv"] is True for tx in confirm_data["transactions"])
    assert all(
        tx["external_reference_id"].startswith("rev:") for tx in confirm_data["transactions"]
    )

    db_session.refresh(user)
    assert user.current_streak_days == 1

    # Re-confirming the exact same batch skips all duplicates cleanly
    retry_res = client.post(
        "/api/v1/transactions/import/confirm",
        headers=headers,
        json=confirm_payload,
    )
    assert retry_res.status_code == 201
    assert retry_res.json()["imported_count"] == 0
    assert retry_res.json()["skipped_duplicate_count"] == 2

    # Explicitly allowing duplicate imports it
    allow_payload = {
        "rows": [{**confirm_payload["rows"][0], "allow_duplicate": True}],
    }
    forced_res = client.post(
        "/api/v1/transactions/import/confirm",
        headers=headers,
        json=allow_payload,
    )
    assert forced_res.status_code == 201
    assert forced_res.json()["imported_count"] == 1


def test_confirm_rolls_back_atomically_on_invalid_or_inactive_category(
    client: TestClient, db_session: Session
) -> None:
    user = _create_user(db_session, email="atomic-csv@example.com")
    groceries = _get_global_category(db_session, "Groceries", CategoryType.EXPENSE)
    inactive_cat = Category(
        user_id=user.id,
        name="Archived Category",
        type=CategoryType.EXPENSE,
        is_active=False,
    )
    db_session.add(inactive_cat)
    db_session.commit()

    # Row 1 valid, Row 2 inactive -> entire batch must fail with 400 and persist nothing
    res = client.post(
        "/api/v1/transactions/import/confirm",
        headers=_auth_headers(user),
        json={
            "rows": [
                {
                    "category_id": groceries.id,
                    "amount": "19.99",
                    "transaction_date": "2026-11-10",
                    "description": "Valid Row",
                    "external_reference_id": "rev:valid1",
                },
                {
                    "category_id": inactive_cat.id,
                    "amount": "5.00",
                    "transaction_date": "2026-11-10",
                    "description": "Inactive Category Row",
                    "external_reference_id": "rev:invalid2",
                },
            ]
        },
    )
    assert res.status_code == 400

    persisted = db_session.scalars(select(Transaction).where(Transaction.user_id == user.id)).all()
    assert persisted == []
    db_session.refresh(user)
    assert user.current_streak_days == 0

    # Non-existent category -> 404
    missing_res = client.post(
        "/api/v1/transactions/import/confirm",
        headers=_auth_headers(user),
        json={
            "rows": [
                {
                    "category_id": 999999,
                    "amount": "10.00",
                    "transaction_date": "2026-11-10",
                    "description": "Missing Cat",
                }
            ]
        },
    )
    assert missing_res.status_code == 404
