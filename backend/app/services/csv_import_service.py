import csv
import hashlib
import io
import re
import unicodedata
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.enums import CategoryType
from app.models.finance import Category, Transaction
from app.models.user import User
from app.schemas.csv_import import (
    CsvImportConfirmRequest,
    CsvImportPreviewResponse,
    CsvImportPreviewRow,
    DuplicateReason,
)
from app.services.category_service import list_categories
from app.services.gamification_service import record_daily_activity, resolve_activity_date
from app.services.transaction_service import CategoryNotFoundError, InactiveCategoryError

MAX_CSV_FILE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_TRANSACTION_AMOUNT = Decimal("9999999999.99")
SUPPORTED_CURRENCY = "RON"
COMPLETED_STATE = "COMPLETED"

REQUIRED_REVOLUT_HEADERS = (
    "type",
    "started date",
    "description",
    "amount",
    "currency",
    "state",
)

EXPENSE_KEYWORD_CATEGORY_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "Groceries",
        (
            "penny",
            "mega image",
            "carrefour",
            "lidl",
            "auchan",
            "kaufland",
            "profi",
            "selgros",
            "freshful",
            "cora",
            "supermarket",
        ),
    ),
    (
        "Food Delivery & Dining",
        (
            "luca",
            "kfc",
            "mcdonald",
            "burger king",
            "glovo",
            "bolt food",
            "tazz",
            "wolt",
            "paul",
            "fornetti",
            "tucano",
            "starbucks",
            "5 to go",
            "cantina",
            "kebap",
            "kebab",
            "shaorma",
            "pizza",
            "restaurant",
            "coffee",
            "cafe",
            "bakery",
            "bistro",
            "pub",
            "bar",
        ),
    ),
    (
        "Transportation",
        (
            "metrorex",
            "cfr",
            "stb",
            "publitrans",
            "uber",
            "bolt",
            "omv",
            "petrom",
            "rompetrol",
            "lukoil",
            "socar",
            "tarom",
            "wizz",
            "ryanair",
            "parcare",
            "parking",
            "taxi",
            "transport",
        ),
    ),
    ("Housing & Rent", ("camin", "chirie", "rent", "imobiliar")),
    (
        "Utilities",
        (
            "digi",
            "orange",
            "vodafone",
            "telekom",
            "enel",
            "ppc",
            "electrica",
            "engie",
            "e.on",
            "apa nova",
            "intretinere",
        ),
    ),
    (
        "Subscriptions",
        (
            "spotify",
            "netflix",
            "disney",
            "hbo",
            "youtube",
            "apple",
            "google one",
            "icloud",
            "audible",
            "openai",
            "chatgpt",
            "amazon prime",
            "patreon",
            "subscription",
        ),
    ),
    (
        "Entertainment",
        (
            "steam",
            "cinema",
            "eventim",
            "iabilet",
            "ticket",
            "concert",
            "bowling",
            "playstation",
            "xbox",
            "nintendo",
            "epic games",
            "humble bundle",
            "tebex",
        ),
    ),
    (
        "Health",
        (
            "dr.max",
            "drmax",
            "catena",
            "dona",
            "help net",
            "farmacia",
            "medlife",
            "regina maria",
            "synevo",
            "clinic",
            "dental",
            "stomatolog",
            "world class",
            "fitness",
            "gym",
        ),
    ),
    (
        "Education",
        (
            "universitat",
            "facultat",
            "udemy",
            "coursera",
            "carturesti",
            "librarie",
            "first copy",
            "copy",
            "print",
        ),
    ),
    (
        "Shopping",
        (
            "emag",
            "altex",
            "flanco",
            "pepco",
            "jumbo",
            "h&m",
            "zara",
            "bershka",
            "pull&bear",
            "decathlon",
            "ikea",
            "dedeman",
            "dm drogerie",
            "sephora",
            "notino",
            "sinsay",
            "reserved",
            "english home",
            "inmedio",
        ),
    ),
)

INCOME_KEYWORD_CATEGORY_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Salary", ("salary", "salariu", "payroll")),
    ("Scholarship", ("scholarship", "bursa")),
    ("Allowance", ("allowance", "alocatie")),
    ("Freelance", ("freelance", "upwork", "fiverr", "invoice")),
    ("Gifts", ("gift", "cadou", "reward")),
)


class InvalidCsvFileError(Exception):
    """Raised when the uploaded CSV file is empty, too large, unreadable, or not Revolut format."""


def _strip_accents(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def normalize_description_key(description: str | None) -> str:
    """Normalize a transaction description for deterministic matching."""
    if not description:
        return ""
    collapsed = re.sub(r"\s+", " ", description.strip())
    return _strip_accents(collapsed).lower()


def _clean_description(raw_description: str | None, fallback_type: str) -> str:
    cleaned = re.sub(r"\s+", " ", (raw_description or "").strip())
    if not cleaned:
        cleaned = fallback_type.strip() or "Revolut Transaction"
    return cleaned[:255]


def decode_csv_bytes(raw_bytes: bytes) -> str:
    """Decode uploaded CSV bytes supporting UTF-8 (with/without BOM), CP1250, and Latin-1."""
    if not raw_bytes:
        raise InvalidCsvFileError("Uploaded CSV file is empty.")
    if len(raw_bytes) > MAX_CSV_FILE_SIZE_BYTES:
        raise InvalidCsvFileError("CSV file exceeds the maximum allowed size of 5 MB.")

    for encoding in ("utf-8-sig", "cp1250", "latin-1"):
        try:
            text = raw_bytes.decode(encoding)
            if text.strip():
                return text
            raise InvalidCsvFileError("Uploaded CSV file contains no data.")
        except UnicodeDecodeError:
            continue

    raise InvalidCsvFileError("Unable to decode CSV file. Please export using UTF-8.")


def detect_csv_delimiter(csv_text: str) -> str:
    """Detect the column delimiter (comma, semicolon, or tab) from the header line."""
    first_non_empty_line = ""
    for line in csv_text.splitlines():
        if line.strip():
            first_non_empty_line = line
            break

    if not first_non_empty_line:
        raise InvalidCsvFileError("Uploaded CSV file contains no header row.")

    counts = {
        ",": first_non_empty_line.count(","),
        ";": first_non_empty_line.count(";"),
        "\t": first_non_empty_line.count("\t"),
    }
    best_delimiter = max(counts, key=lambda sep: counts[sep])
    return best_delimiter if counts[best_delimiter] > 0 else ","


def parse_decimal_value(raw_value: str | None) -> Decimal:
    """Parse a numeric amount supporting standard (1234.56) and European (1.234,56) notation."""
    cleaned = (raw_value or "").strip().replace("\u00a0", "").replace(" ", "")
    if not cleaned:
        raise ValueError("Missing numeric value.")

    if "," in cleaned and "." in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        cleaned = cleaned.replace(",", ".")

    try:
        return Decimal(cleaned)
    except InvalidOperation as exc:
        raise ValueError(f"Invalid numeric value '{raw_value}'.") from exc


def parse_revolut_date(raw_timestamp: str | None) -> date:
    """Parse a Revolut timestamp/date string into a calendar date."""
    cleaned = (raw_timestamp or "").strip()
    if not cleaned:
        raise ValueError("Missing transaction date.")

    date_formats = (
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d %H:%M",
        "%Y-%m-%d",
        "%d.%m.%Y %H:%M:%S",
        "%d.%m.%Y %H:%M",
        "%d.%m.%Y",
        "%d/%m/%Y %H:%M:%S",
        "%d/%m/%Y",
    )
    for fmt in date_formats:
        try:
            return datetime.strptime(cleaned, fmt).date()
        except ValueError:
            continue

    # Fallback: ISO timestamp with T separator or fractional seconds
    try:
        return datetime.fromisoformat(cleaned.replace("Z", "+00:00")).date()
    except ValueError as exc:
        raise ValueError(f"Unsupported date format '{cleaned}'.") from exc


def compute_revolut_fingerprint(
    *,
    revolut_type: str,
    started_timestamp: str,
    raw_amount: Decimal,
    fee: Decimal,
    currency: str,
    description: str,
    balance: str,
) -> str:
    """Build a stable external_reference_id for a Revolut CSV row."""
    canonical = "|".join(
        [
            "revolut",
            revolut_type.strip().lower(),
            re.sub(r"\s+", " ", started_timestamp.strip()),
            f"{raw_amount.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP):.2f}",
            f"{fee.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP):.2f}",
            currency.strip().upper(),
            normalize_description_key(description),
            balance.strip(),
        ]
    )
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:32]
    return f"rev:{digest}"


def suggest_category(
    *,
    description: str,
    revolut_type: str,
    category_type: CategoryType,
    categories: list[Category],
) -> Category | None:
    """Suggest the best matching active category based on Revolut merchant/type keywords."""
    typed_categories = [cat for cat in categories if cat.type == category_type]
    if not typed_categories:
        return None

    by_lower_name = {cat.name.lower(): cat for cat in typed_categories}
    haystack = f"{normalize_description_key(description)} {revolut_type.strip().lower()}"

    rules = (
        EXPENSE_KEYWORD_CATEGORY_RULES
        if category_type == CategoryType.EXPENSE
        else INCOME_KEYWORD_CATEGORY_RULES
    )
    for category_name, keywords in rules:
        if any(keyword in haystack for keyword in keywords):
            matched = by_lower_name.get(category_name.lower())
            if matched is not None:
                return matched

    fallback_name = "other expense" if category_type == CategoryType.EXPENSE else "other income"
    return by_lower_name.get(fallback_name, typed_categories[0])


def _load_existing_dedup_sets(
    db: Session,
    *,
    user_id: int,
) -> tuple[set[str], set[tuple[date, CategoryType, Decimal, str]]]:
    """Load existing external reference IDs and manual transaction signatures for a user."""
    stmt = (
        select(
            Transaction.external_reference_id,
            Transaction.transaction_date,
            Category.type,
            Transaction.amount,
            Transaction.description,
        )
        .join(Transaction.category)
        .where(Transaction.user_id == user_id)
    )
    existing_refs: set[str] = set()
    existing_signatures: set[tuple[date, CategoryType, Decimal, str]] = set()

    for ext_ref, tx_date, cat_type, amount, description in db.execute(stmt).all():
        if ext_ref:
            existing_refs.add(ext_ref)
        existing_signatures.add(
            (
                tx_date,
                cat_type,
                Decimal(amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
                normalize_description_key(description),
            )
        )

    return existing_refs, existing_signatures


def preview_revolut_csv(
    db: Session,
    *,
    user_id: int,
    raw_bytes: bytes,
    filename: str,
) -> CsvImportPreviewResponse:
    """Parse a Revolut CSV export, filter to completed RON rows, and detect duplicates."""
    csv_text = decode_csv_bytes(raw_bytes)
    delimiter = detect_csv_delimiter(csv_text)

    reader = csv.DictReader(io.StringIO(csv_text, newline=""), delimiter=delimiter)
    if not reader.fieldnames:
        raise InvalidCsvFileError("CSV file is missing a header row.")

    header_map: dict[str, str] = {}
    for field in reader.fieldnames:
        if field is not None:
            normalized_header = field.strip().lower()
            if normalized_header and normalized_header not in header_map:
                header_map[normalized_header] = field

    missing_headers = [h for h in REQUIRED_REVOLUT_HEADERS if h not in header_map]
    if missing_headers:
        missing_display = ", ".join(missing_headers)
        raise InvalidCsvFileError(
            "Unsupported CSV format. Expected a Revolut export with columns: "
            "Type, Started Date, Description, Amount, Currency, State. "
            f"Missing: {missing_display}."
        )

    categories = list_categories(db, user_id=user_id)
    existing_refs, existing_signatures = _load_existing_dedup_sets(db, user_id=user_id)
    seen_file_refs: set[str] = set()

    preview_rows: list[CsvImportPreviewRow] = []
    total_rows_read = 0
    valid_count = 0
    duplicate_count = 0
    error_count = 0
    skipped_non_ron_count = 0
    skipped_non_completed_count = 0

    def get_col(row: dict[str | None, str | None], normalized_name: str) -> str:
        orig_key = header_map.get(normalized_name)
        if orig_key is None:
            return ""
        val = row.get(orig_key)
        return val.strip() if isinstance(val, str) else ""

    for row_number, raw_row in enumerate(reader, start=2):
        # Skip completely empty lines
        if not any(
            isinstance(value, str) and value.strip()
            for key, value in raw_row.items()
            if key is not None
        ):
            continue

        total_rows_read += 1

        revolut_type = get_col(raw_row, "type") or "Unknown"
        currency = get_col(raw_row, "currency").upper()
        state = get_col(raw_row, "state").upper()
        started_raw = get_col(raw_row, "started date")
        completed_raw = get_col(raw_row, "completed date")
        description_raw = get_col(raw_row, "description")
        amount_raw = get_col(raw_row, "amount")
        fee_raw = get_col(raw_row, "fee")
        balance_raw = get_col(raw_row, "balance")

        if currency != SUPPORTED_CURRENCY:
            skipped_non_ron_count += 1
            continue

        if state != COMPLETED_STATE:
            skipped_non_completed_count += 1
            continue

        row_errors: list[str] = []
        tx_date: date | None = None
        timestamp_for_hash = started_raw or completed_raw

        try:
            tx_date = parse_revolut_date(timestamp_for_hash)
        except ValueError as exc:
            row_errors.append(str(exc))

        raw_amount: Decimal | None = None
        try:
            raw_amount = parse_decimal_value(amount_raw)
        except ValueError as exc:
            row_errors.append(f"Amount: {exc}")

        fee = Decimal("0.00")
        if fee_raw:
            try:
                fee = parse_decimal_value(fee_raw).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            except ValueError as exc:
                row_errors.append(f"Fee: {exc}")

        description = _clean_description(description_raw, revolut_type)

        category_type: CategoryType | None = None
        effective_amount: Decimal | None = None

        if raw_amount is not None:
            if raw_amount == Decimal("0"):
                row_errors.append("Amount must be non-zero.")
            elif raw_amount < Decimal("0"):
                category_type = CategoryType.EXPENSE
                effective_amount = (abs(raw_amount) + abs(fee)).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
            else:
                category_type = CategoryType.INCOME
                net_income = (raw_amount - abs(fee)).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                effective_amount = (
                    net_income
                    if net_income > Decimal("0")
                    else raw_amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                )

            if effective_amount is not None and effective_amount > MAX_TRANSACTION_AMOUNT:
                row_errors.append("Amount exceeds maximum supported value.")

        if row_errors or tx_date is None or category_type is None or effective_amount is None:
            error_count += 1
            preview_rows.append(
                CsvImportPreviewRow(
                    row_number=row_number,
                    revolut_type=revolut_type,
                    transaction_date=tx_date,
                    type=category_type,
                    amount=effective_amount,
                    fee=fee,
                    currency=currency,
                    description=description,
                    suggested_category_id=None,
                    suggested_category_name=None,
                    external_reference_id=None,
                    is_duplicate=False,
                    duplicate_reason=None,
                    errors=row_errors,
                )
            )
            continue

        assert raw_amount is not None
        fingerprint = compute_revolut_fingerprint(
            revolut_type=revolut_type,
            started_timestamp=timestamp_for_hash,
            raw_amount=raw_amount,
            fee=fee,
            currency=currency,
            description=description,
            balance=balance_raw,
        )

        is_duplicate = False
        duplicate_reason: DuplicateReason | None = None
        signature = (
            tx_date,
            category_type,
            effective_amount,
            normalize_description_key(description),
        )

        if fingerprint in existing_refs:
            is_duplicate = True
            duplicate_reason = "existing_import"
        elif fingerprint in seen_file_refs:
            is_duplicate = True
            duplicate_reason = "duplicate_in_file"
        elif signature in existing_signatures:
            is_duplicate = True
            duplicate_reason = "existing_transaction"

        seen_file_refs.add(fingerprint)

        suggested = suggest_category(
            description=description,
            revolut_type=revolut_type,
            category_type=category_type,
            categories=categories,
        )

        if is_duplicate:
            duplicate_count += 1
        else:
            valid_count += 1

        preview_rows.append(
            CsvImportPreviewRow(
                row_number=row_number,
                revolut_type=revolut_type,
                transaction_date=tx_date,
                type=category_type,
                amount=effective_amount,
                fee=fee,
                currency=currency,
                description=description,
                suggested_category_id=suggested.id if suggested else None,
                suggested_category_name=suggested.name if suggested else None,
                external_reference_id=fingerprint,
                is_duplicate=is_duplicate,
                duplicate_reason=duplicate_reason,
                errors=[],
            )
        )

    return CsvImportPreviewResponse(
        filename=filename or "statement.csv",
        source_format="revolut",
        currency="RON",
        total_rows_read=total_rows_read,
        valid_count=valid_count,
        duplicate_count=duplicate_count,
        error_count=error_count,
        skipped_non_ron_count=skipped_non_ron_count,
        skipped_non_completed_count=skipped_non_completed_count,
        rows=preview_rows,
    )


def _validate_accessible_active_categories(
    db: Session,
    *,
    user_id: int,
    category_ids: set[int],
) -> None:
    stmt = select(Category).where(
        Category.id.in_(category_ids),
        or_(Category.user_id.is_(None), Category.user_id == user_id),
    )
    found = {category.id: category for category in db.scalars(stmt).all()}

    for category_id in category_ids:
        category = found.get(category_id)
        if category is None:
            raise CategoryNotFoundError(f"Category {category_id} not found.")
        if not category.is_active:
            raise InactiveCategoryError(f"Selected category '{category.name}' is inactive.")


def confirm_csv_import(
    db: Session,
    user: User,
    payload: CsvImportConfirmRequest,
    *,
    tz_name: str | None = None,
) -> tuple[list[Transaction], int]:
    """Atomically persist confirmed CSV transactions and update the user's daily streak once."""
    activity_date = resolve_activity_date(tz_name=tz_name)
    category_ids = {row.category_id for row in payload.rows}
    _validate_accessible_active_categories(db, user_id=user.id, category_ids=category_ids)

    candidate_refs = {
        row.external_reference_id for row in payload.rows if row.external_reference_id is not None
    }
    existing_refs: set[str] = set()
    if candidate_refs:
        ref_stmt = select(Transaction.external_reference_id).where(
            Transaction.user_id == user.id,
            Transaction.external_reference_id.in_(candidate_refs),
        )
        existing_refs = {ref for ref in db.scalars(ref_stmt).all() if ref is not None}

    seen_batch_refs: set[str] = set()
    created_transactions: list[Transaction] = []
    skipped_duplicate_count = 0

    for row in payload.rows:
        ext_ref = row.external_reference_id
        if not row.allow_duplicate and ext_ref is not None:
            if ext_ref in existing_refs or ext_ref in seen_batch_refs:
                skipped_duplicate_count += 1
                continue

        if ext_ref is not None:
            seen_batch_refs.add(ext_ref)

        transaction = Transaction(
            user_id=user.id,
            category_id=row.category_id,
            amount=row.amount,
            transaction_date=row.transaction_date,
            description=row.description,
            imported_from_csv=True,
            external_reference_id=ext_ref,
        )
        db.add(transaction)
        created_transactions.append(transaction)

    if created_transactions:
        record_daily_activity(db, user, activity_date=activity_date)
        db.commit()
    else:
        db.rollback()
        return [], skipped_duplicate_count

    created_ids = [tx.id for tx in created_transactions]
    hydrated_stmt = (
        select(Transaction)
        .options(joinedload(Transaction.category))
        .where(Transaction.id.in_(created_ids), Transaction.user_id == user.id)
    )
    by_id = {tx.id: tx for tx in db.scalars(hydrated_stmt).unique().all()}
    ordered_results = [by_id[tx_id] for tx_id in created_ids if tx_id in by_id]
    return ordered_results, skipped_duplicate_count
