from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session, joinedload

from app.models.enums import BadgeCriteria, CategoryType, ChallengeStatus, PointsReason, UserRole
from app.models.finance import Category, MonthlyBudget, Transaction
from app.models.gamification import Badge, Challenge, PointsLedger, UserBadge, UserChallenge
from app.models.user import User
from app.schemas.gamification import (
    BadgeProgressResponse,
    ChallengeCreateRequest,
    ChallengeFilterTag,
    ChallengeItemResponse,
    ChallengeParticipantDetailResponse,
    ChallengeParticipantPreviewResponse,
    ChallengeUpdateRequest,
    GamificationOverviewResponse,
    ManagedChallengeDetailResponse,
    ManagedChallengeItemResponse,
    ManagedChallengeStatus,
    ModeratorChallengesOverviewResponse,
    ModeratorChallengesSummaryResponse,
    MonthlyRoutineStatusResponse,
    NextBadgeMilestoneResponse,
    PointsHistoryResponse,
    PointsLedgerEntryResponse,
    UserChallengeResponse,
)

MONTHLY_BUDGET_REWARD_POINTS = 50
RECURRING_BUDGET_MONTH = date(2000, 1, 1)
MILESTONE_TRACK_MAX_POINTS = 600


class InvalidTimezoneError(Exception):
    """Raised when a client supplies an unrecognized IANA timezone name."""


class ChallengeNotFoundError(Exception):
    """Raised when a challenge does not exist."""


class ChallengeUnavailableError(Exception):
    """Raised when a challenge is inactive or outside its availability window."""


class ChallengeAlreadyJoinedError(Exception):
    """Raised when a user tries to join a challenge they have already joined."""


class ChallengeCategoryNotFoundError(Exception):
    """Raised when a target category for a challenge does not exist."""


class InvalidChallengeCategoryError(Exception):
    """Raised when a target category for a challenge is inactive or not an expense category."""


class InvalidChallengeDataError(Exception):
    """Raised when challenge parameters violate domain rules."""


class ChallengeForbiddenError(Exception):
    """Raised when a moderator attempts to manage a challenge they do not own."""


class ChallengeHasParticipantsError(Exception):
    """Raised when trying to delete a challenge that already has enrolled participants."""


def resolve_activity_date(tz_name: str | None = None, *, now_utc: datetime | None = None) -> date:
    """Resolve the current calendar date in the given IANA timezone (defaults to UTC)."""
    current_utc = now_utc or datetime.now(UTC)
    if current_utc.tzinfo is None:
        current_utc = current_utc.replace(tzinfo=UTC)

    if tz_name is None or not tz_name.strip():
        return current_utc.astimezone(UTC).date()

    cleaned_tz = tz_name.strip()
    try:
        zone = ZoneInfo(cleaned_tz)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise InvalidTimezoneError(f"Invalid timezone '{cleaned_tz}'.") from exc

    return current_utc.astimezone(zone).date()


def compute_next_streak(
    current_streak_days: int,
    last_activity_date: date | None,
    activity_date: date,
) -> tuple[int, date]:
    """Compute the updated (current_streak_days, last_activity_date) for an activity date."""
    if last_activity_date is None:
        return 1, activity_date

    if activity_date <= last_activity_date:
        # Unify multiple operations on the same day and never regress on timezone overlap.
        return current_streak_days, last_activity_date

    if activity_date == last_activity_date + timedelta(days=1):
        return current_streak_days + 1, activity_date

    # At least one full calendar day was missed: restart streak at 1 for today.
    return 1, activity_date


def _ensure_utc(moment: datetime | None) -> datetime:
    current = moment or datetime.now(UTC)
    if current.tzinfo is None:
        return current.replace(tzinfo=UTC)
    return current.astimezone(UTC)


def _month_start(target: date) -> date:
    return date(target.year, target.month, 1)


def _previous_month_start(reference_date: date) -> date:
    if reference_date.month == 1:
        return date(reference_date.year - 1, 12, 1)
    return date(reference_date.year, reference_date.month - 1, 1)


def _next_month_start(month_start: date) -> date:
    if month_start.month == 12:
        return date(month_start.year + 1, 1, 1)
    return date(month_start.year, month_start.month + 1, 1)


def derive_challenge_filter_tag(challenge: Challenge) -> ChallengeFilterTag:
    """Derive a catalog filter tag (weekly | monthly | budgeting) from challenge attributes."""
    if challenge.duration_days <= 14:
        return "weekly"
    if challenge.category_id is None or "budget" in (challenge.title or "").lower():
        return "budgeting"
    return "monthly"


def derive_managed_challenge_status(
    challenge: Challenge,
    *,
    today: date | None = None,
) -> ManagedChallengeStatus:
    """Derive the moderator lifecycle status (active | upcoming | completed) for a challenge."""
    current_day = today or datetime.now(UTC).date()
    if not challenge.is_active or challenge.available_until < current_day:
        return "completed"
    if challenge.available_from > current_day:
        return "upcoming"
    return "active"


def get_user_total_points(db: Session, user_id: int) -> int:
    """Return the user's net points balance summed from the immutable points ledger."""
    total = db.scalar(
        select(func.coalesce(func.sum(PointsLedger.points_delta), 0)).where(
            PointsLedger.user_id == user_id
        )
    )
    return int(total or 0)


def award_points(
    db: Session,
    *,
    user_id: int,
    points_delta: int,
    reason: PointsReason,
    period_month: date | None = None,
    user_challenge_id: int | None = None,
    reversal_of_id: int | None = None,
    note: str | None = None,
) -> PointsLedger | None:
    """Insert a points ledger entry idempotently, honoring unique partial indexes."""
    if points_delta == 0:
        raise ValueError("points_delta must be non-zero.")

    normalized_month = _month_start(period_month) if period_month is not None else None
    values = {
        "user_id": user_id,
        "points_delta": points_delta,
        "reason": reason,
        "period_month": normalized_month,
        "user_challenge_id": user_challenge_id,
        "reversal_of_id": reversal_of_id,
        "note": note[:255] if note else None,
    }

    insert_stmt = pg_insert(PointsLedger).values(**values)
    if reason == PointsReason.MONTHLY_BUDGET:
        insert_stmt = insert_stmt.on_conflict_do_nothing(
            index_elements=[PointsLedger.user_id, PointsLedger.period_month],
            index_where=text("reason = 'monthly_budget'"),
        )
    elif reason == PointsReason.CHALLENGE_COMPLETED:
        insert_stmt = insert_stmt.on_conflict_do_nothing(
            index_elements=[PointsLedger.user_challenge_id],
            index_where=text("reason = 'challenge_completed'"),
        )
    elif reason == PointsReason.REVERSAL:
        insert_stmt = insert_stmt.on_conflict_do_nothing(
            index_elements=[PointsLedger.reversal_of_id],
            index_where=text("reason = 'reversal'"),
        )

    inserted_id = db.scalar(insert_stmt.returning(PointsLedger.id))
    db.flush()
    if inserted_id is None:
        return None
    return db.get(PointsLedger, inserted_id)


def _get_completed_challenges_count(db: Session, user_id: int) -> int:
    count = db.scalar(
        select(func.count(UserChallenge.id)).where(
            UserChallenge.user_id == user_id,
            UserChallenge.status == ChallengeStatus.COMPLETED,
        )
    )
    return int(count or 0)


def evaluate_and_award_badges(db: Session, user: User) -> list[UserBadge]:
    """Evaluate all active badges for a user and award any newly satisfied ones idempotently."""
    active_badges = list(
        db.scalars(
            select(Badge)
            .where(Badge.is_active.is_(True))
            .order_by(Badge.criteria_type.asc(), Badge.criteria_value.asc(), Badge.id.asc())
        ).all()
    )
    if not active_badges:
        return []

    existing_badge_ids = set(
        db.scalars(select(UserBadge.badge_id).where(UserBadge.user_id == user.id)).all()
    )

    total_points = get_user_total_points(db, user.id)
    streak_days = int(user.current_streak_days or 0)
    completed_challenges = _get_completed_challenges_count(db, user.id)

    metrics = {
        BadgeCriteria.POINTS: total_points,
        BadgeCriteria.STREAK_DAYS: streak_days,
        BadgeCriteria.CHALLENGES_COMPLETED: completed_challenges,
    }

    rows_to_insert: list[dict[str, int]] = []
    for badge in active_badges:
        if badge.id in existing_badge_ids:
            continue
        if metrics.get(badge.criteria_type, 0) >= badge.criteria_value:
            rows_to_insert.append({"user_id": user.id, "badge_id": badge.id})

    if not rows_to_insert:
        return []

    stmt = (
        pg_insert(UserBadge)
        .values(rows_to_insert)
        .on_conflict_do_nothing(index_elements=[UserBadge.user_id, UserBadge.badge_id])
        .returning(UserBadge.badge_id)
    )
    inserted_badge_ids = list(db.scalars(stmt).all())
    db.flush()
    if not inserted_badge_ids:
        return []

    return list(
        db.scalars(
            select(UserBadge)
            .options(joinedload(UserBadge.badge))
            .where(
                UserBadge.user_id == user.id,
                UserBadge.badge_id.in_(inserted_badge_ids),
            )
        )
        .unique()
        .all()
    )


def _compute_challenge_spending(
    db: Session,
    *,
    user_id: int,
    category_id: int | None,
    started_at: datetime,
    ends_at: datetime,
) -> Decimal:
    """Compute total expense spending for a user within a challenge window."""
    start_date = _ensure_utc(started_at).date()
    end_date = _ensure_utc(ends_at).date()

    stmt = (
        select(func.coalesce(func.sum(Transaction.amount), 0))
        .join(Transaction.category)
        .where(
            Transaction.user_id == user_id,
            Category.type == CategoryType.EXPENSE,
            Transaction.transaction_date >= start_date,
            Transaction.transaction_date <= end_date,
        )
    )
    if category_id is not None:
        stmt = stmt.where(Transaction.category_id == category_id)

    spent = db.scalar(stmt)
    return Decimal(spent or 0).quantize(Decimal("0.01"))


def _get_challenge_net_points(db: Session, user_challenge_id: int) -> int:
    total = db.scalar(
        select(func.coalesce(func.sum(PointsLedger.points_delta), 0)).where(
            PointsLedger.user_challenge_id == user_challenge_id
        )
    )
    return int(total or 0)


def _award_challenge_completion_points(
    db: Session,
    *,
    user_id: int,
    participation: UserChallenge,
    challenge: Challenge,
) -> None:
    """Award challenge completion points idempotently, restoring if previously reversed."""
    existing_completion = db.scalar(
        select(PointsLedger).where(
            PointsLedger.user_challenge_id == participation.id,
            PointsLedger.reason == PointsReason.CHALLENGE_COMPLETED,
        )
    )
    if existing_completion is None:
        award_points(
            db,
            user_id=user_id,
            points_delta=challenge.points_reward,
            reason=PointsReason.CHALLENGE_COMPLETED,
            user_challenge_id=participation.id,
            note=f"Completed challenge: {challenge.title}",
        )
        return

    if _get_challenge_net_points(db, participation.id) <= 0:
        award_points(
            db,
            user_id=user_id,
            points_delta=challenge.points_reward,
            reason=PointsReason.ADMIN_ADJUSTMENT,
            user_challenge_id=participation.id,
            note=f"Challenge re-evaluated as completed: {challenge.title}",
        )


def _reverse_challenge_completion_points(
    db: Session,
    *,
    user_id: int,
    participation: UserChallenge,
    challenge: Challenge,
) -> None:
    """Reverse awarded points when a completed challenge fails after transaction edits."""
    net_points = _get_challenge_net_points(db, participation.id)
    if net_points <= 0:
        return

    completion_entry = db.scalar(
        select(PointsLedger)
        .where(
            PointsLedger.user_challenge_id == participation.id,
            PointsLedger.reason == PointsReason.CHALLENGE_COMPLETED,
        )
        .order_by(PointsLedger.id.desc())
    )
    if completion_entry is not None:
        existing_reversal = db.scalar(
            select(PointsLedger.id).where(
                PointsLedger.reversal_of_id == completion_entry.id,
                PointsLedger.reason == PointsReason.REVERSAL,
            )
        )
        if existing_reversal is None:
            award_points(
                db,
                user_id=user_id,
                points_delta=-completion_entry.points_delta,
                reason=PointsReason.REVERSAL,
                user_challenge_id=participation.id,
                reversal_of_id=completion_entry.id,
                note=f"Reversed after transaction update: {challenge.title}",
            )
            return

    award_points(
        db,
        user_id=user_id,
        points_delta=-net_points,
        reason=PointsReason.ADMIN_ADJUSTMENT,
        user_challenge_id=participation.id,
        note=f"Challenge re-evaluated as failed: {challenge.title}",
    )


def evaluate_user_challenges(
    db: Session,
    user: User,
    *,
    now_utc: datetime | None = None,
) -> list[UserChallenge]:
    """Evaluate user challenges, handling failures, completions, and transaction re-evaluations."""
    now = _ensure_utc(now_utc)
    participations = list(
        db.scalars(
            select(UserChallenge)
            .options(joinedload(UserChallenge.challenge).joinedload(Challenge.category))
            .where(UserChallenge.user_id == user.id)
            .order_by(UserChallenge.ends_at.asc(), UserChallenge.id.asc())
        )
        .unique()
        .all()
    )

    settled: list[UserChallenge] = []
    any_completed = False

    for uc in participations:
        challenge = uc.challenge
        spent = _compute_challenge_spending(
            db,
            user_id=user.id,
            category_id=challenge.category_id,
            started_at=uc.started_at,
            ends_at=uc.ends_at,
        )
        ends_at = _ensure_utc(uc.ends_at)
        rule_violated = spent > challenge.max_amount

        if uc.status == ChallengeStatus.ACTIVE:
            if rule_violated:
                uc.status = ChallengeStatus.FAILED
                uc.finished_at = now
                settled.append(uc)
            elif now >= ends_at:
                uc.status = ChallengeStatus.COMPLETED
                uc.finished_at = now
                _award_challenge_completion_points(
                    db,
                    user_id=user.id,
                    participation=uc,
                    challenge=challenge,
                )
                settled.append(uc)
                any_completed = True
        elif uc.status == ChallengeStatus.FAILED:
            if not rule_violated:
                if now >= ends_at:
                    uc.status = ChallengeStatus.COMPLETED
                    uc.finished_at = now
                    _award_challenge_completion_points(
                        db,
                        user_id=user.id,
                        participation=uc,
                        challenge=challenge,
                    )
                    any_completed = True
                else:
                    uc.status = ChallengeStatus.ACTIVE
                    uc.finished_at = None
                settled.append(uc)
        elif uc.status == ChallengeStatus.COMPLETED:
            if rule_violated:
                uc.status = ChallengeStatus.FAILED
                uc.finished_at = now
                _reverse_challenge_completion_points(
                    db,
                    user_id=user.id,
                    participation=uc,
                    challenge=challenge,
                )
                settled.append(uc)

    if settled:
        db.flush()
    if any_completed:
        evaluate_and_award_badges(db, user)

    return settled


def record_daily_activity(
    db: Session,
    user: User,
    *,
    tz_name: str | None = None,
    activity_date: date | None = None,
) -> User:
    """Atomically update the user's daily activity streak and evaluate challenges/badges."""
    target_date = (
        activity_date if activity_date is not None else resolve_activity_date(tz_name=tz_name)
    )
    locked_user = db.scalar(select(User).where(User.id == user.id).with_for_update())
    target_user = locked_user if locked_user is not None else user

    new_streak, new_last_date = compute_next_streak(
        target_user.current_streak_days,
        target_user.last_activity_date,
        target_date,
    )
    target_user.current_streak_days = new_streak
    target_user.last_activity_date = new_last_date
    db.flush()

    evaluate_user_challenges(db, target_user)
    evaluate_and_award_badges(db, target_user)
    return target_user


def _validate_challenge_category(db: Session, category_id: int) -> Category:
    category = db.scalar(select(Category).where(Category.id == category_id))
    if category is None or category.user_id is not None:
        raise ChallengeCategoryNotFoundError("Global expense category not found.")
    if not category.is_active:
        raise InvalidChallengeCategoryError("Selected category is inactive.")
    if category.type != CategoryType.EXPENSE:
        raise InvalidChallengeCategoryError("Challenges can only target expense categories.")
    return category


def create_challenge(
    db: Session,
    creator: User,
    payload: ChallengeCreateRequest,
) -> Challenge:
    """Create a new spending challenge template (moderator-only)."""
    if payload.available_until < payload.available_from:
        raise InvalidChallengeDataError("available_until must be on or after available_from.")
    if payload.max_amount < Decimal("0.00"):
        raise InvalidChallengeDataError("max_amount must be non-negative.")
    if payload.duration_days <= 0:
        raise InvalidChallengeDataError("duration_days must be greater than zero.")
    if payload.points_reward <= 0:
        raise InvalidChallengeDataError("points_reward must be greater than zero.")

    if payload.category_id is not None:
        _validate_challenge_category(db, payload.category_id)

    challenge = Challenge(
        created_by=creator.id,
        title=payload.title,
        description=payload.description,
        category_id=payload.category_id,
        max_amount=payload.max_amount,
        duration_days=payload.duration_days,
        available_from=payload.available_from,
        available_until=payload.available_until,
        points_reward=payload.points_reward,
        is_active=payload.is_active,
    )
    db.add(challenge)
    db.commit()

    hydrated = db.scalar(
        select(Challenge)
        .options(joinedload(Challenge.category))
        .where(Challenge.id == challenge.id)
    )
    assert hydrated is not None
    return hydrated


def join_challenge(
    db: Session,
    user: User,
    challenge_id: int,
    *,
    now_utc: datetime | None = None,
) -> UserChallenge:
    """Enroll the current user in an available active challenge."""
    now = _ensure_utc(now_utc)
    today = now.date()

    challenge = db.scalar(
        select(Challenge)
        .options(joinedload(Challenge.category))
        .where(Challenge.id == challenge_id)
    )
    if challenge is None:
        raise ChallengeNotFoundError("Challenge not found.")

    if not challenge.is_active or not (
        challenge.available_from <= today <= challenge.available_until
    ):
        raise ChallengeUnavailableError("This challenge is not currently available to join.")

    existing = db.scalar(
        select(UserChallenge).where(
            UserChallenge.user_id == user.id,
            UserChallenge.challenge_id == challenge.id,
        )
    )
    if existing is not None:
        raise ChallengeAlreadyJoinedError("You have already joined this challenge.")

    ends_at = now + timedelta(days=challenge.duration_days)
    participation = UserChallenge(
        user_id=user.id,
        challenge_id=challenge.id,
        started_at=now,
        ends_at=ends_at,
        status=ChallengeStatus.ACTIVE,
    )
    db.add(participation)
    db.commit()

    hydrated = db.scalar(
        select(UserChallenge)
        .options(joinedload(UserChallenge.challenge).joinedload(Challenge.category))
        .where(UserChallenge.id == participation.id)
    )
    assert hydrated is not None
    return hydrated


def to_challenge_item_response(
    challenge: Challenge,
    *,
    user_status: ChallengeStatus | None = None,
) -> ChallengeItemResponse:
    """Serialize a Challenge ORM instance into ChallengeItemResponse."""
    return ChallengeItemResponse(
        id=challenge.id,
        created_by=challenge.created_by,
        title=challenge.title,
        description=challenge.description,
        category_id=challenge.category_id,
        category_name=challenge.category.name if challenge.category is not None else None,
        max_amount=challenge.max_amount,
        duration_days=challenge.duration_days,
        available_from=challenge.available_from,
        available_until=challenge.available_until,
        points_reward=challenge.points_reward,
        is_active=challenge.is_active,
        filter_tag=derive_challenge_filter_tag(challenge),
        is_joined=user_status is not None,
        user_challenge_status=user_status,
        created_at=challenge.created_at,
    )


def to_user_challenge_response(
    db: Session,
    participation: UserChallenge,
    *,
    now_utc: datetime | None = None,
) -> UserChallengeResponse:
    """Serialize a UserChallenge ORM instance with live elapsed/remaining days and spending."""
    now = _ensure_utc(now_utc)
    challenge = participation.challenge
    started_at = _ensure_utc(participation.started_at)
    ends_at = _ensure_utc(participation.ends_at)
    duration_days = max(1, int(challenge.duration_days))

    reference_time = _ensure_utc(participation.finished_at) if participation.finished_at else now
    elapsed_seconds = max(0.0, (reference_time - started_at).total_seconds())
    total_seconds = max(1.0, (ends_at - started_at).total_seconds())

    elapsed_days = min(duration_days, max(0, int(elapsed_seconds // 86400)))
    if participation.status == ChallengeStatus.ACTIVE:
        remaining_days = max(0, (ends_at.date() - now.date()).days)
        progress_percentage = round(min(100.0, (elapsed_seconds / total_seconds) * 100.0), 1)
    elif participation.status == ChallengeStatus.COMPLETED:
        elapsed_days = duration_days
        remaining_days = 0
        progress_percentage = 100.0
    else:
        remaining_days = 0
        progress_percentage = round(min(100.0, (elapsed_seconds / total_seconds) * 100.0), 1)

    spent_amount = _compute_challenge_spending(
        db,
        user_id=participation.user_id,
        category_id=challenge.category_id,
        started_at=started_at,
        ends_at=ends_at,
    )

    return UserChallengeResponse(
        id=participation.id,
        user_id=participation.user_id,
        challenge_id=participation.challenge_id,
        title=challenge.title,
        description=challenge.description,
        category_id=challenge.category_id,
        category_name=challenge.category.name if challenge.category is not None else None,
        max_amount=challenge.max_amount,
        duration_days=challenge.duration_days,
        points_reward=challenge.points_reward,
        filter_tag=derive_challenge_filter_tag(challenge),
        started_at=started_at,
        ends_at=ends_at,
        status=participation.status,
        finished_at=participation.finished_at,
        elapsed_days=elapsed_days,
        remaining_days=remaining_days,
        spent_amount=spent_amount,
        progress_percentage=progress_percentage,
    )


def list_available_challenges(
    db: Session,
    user: User,
    *,
    filter_tag: ChallengeFilterTag | None = None,
    today: date | None = None,
) -> list[ChallengeItemResponse]:
    """List active challenges currently within their availability window."""
    current_day = today or datetime.now(UTC).date()
    challenges = list(
        db.scalars(
            select(Challenge)
            .options(joinedload(Challenge.category))
            .where(
                Challenge.is_active.is_(True),
                Challenge.available_from <= current_day,
                Challenge.available_until >= current_day,
            )
            .order_by(Challenge.created_at.desc(), Challenge.id.desc())
        )
        .unique()
        .all()
    )

    joined_status_map = {
        uc.challenge_id: uc.status
        for uc in db.scalars(select(UserChallenge).where(UserChallenge.user_id == user.id)).all()
    }

    items: list[ChallengeItemResponse] = []
    for challenge in challenges:
        item = to_challenge_item_response(
            challenge,
            user_status=joined_status_map.get(challenge.id),
        )
        if filter_tag is not None and item.filter_tag != filter_tag:
            continue
        items.append(item)

    return items


def list_user_badges(db: Session, user: User) -> list[BadgeProgressResponse]:
    """Evaluate and return all active badges with the user's progress and unlock state."""
    evaluate_and_award_badges(db, user)

    badges = list(
        db.scalars(
            select(Badge)
            .where(Badge.is_active.is_(True))
            .order_by(Badge.criteria_type.asc(), Badge.criteria_value.asc(), Badge.id.asc())
        ).all()
    )
    awarded_map = {
        ub.badge_id: ub.awarded_at
        for ub in db.scalars(select(UserBadge).where(UserBadge.user_id == user.id)).all()
    }

    total_points = get_user_total_points(db, user.id)
    streak_days = int(user.current_streak_days or 0)
    completed_challenges = _get_completed_challenges_count(db, user.id)
    metrics = {
        BadgeCriteria.POINTS: total_points,
        BadgeCriteria.STREAK_DAYS: streak_days,
        BadgeCriteria.CHALLENGES_COMPLETED: completed_challenges,
    }

    results: list[BadgeProgressResponse] = []
    for badge in badges:
        current_value = metrics.get(badge.criteria_type, 0)
        awarded_at = awarded_map.get(badge.id)
        is_unlocked = awarded_at is not None
        progress_pct = (
            100.0
            if is_unlocked
            else round(min(100.0, (current_value / badge.criteria_value) * 100.0), 1)
        )
        results.append(
            BadgeProgressResponse(
                id=badge.id,
                name=badge.name,
                description=badge.description,
                icon=badge.icon,
                criteria_type=badge.criteria_type,
                criteria_value=badge.criteria_value,
                current_value=current_value,
                progress_percentage=progress_pct,
                is_unlocked=is_unlocked,
                awarded_at=awarded_at,
            )
        )
    return results


def get_points_history(
    db: Session,
    user: User,
    *,
    limit: int = 100,
    offset: int = 0,
) -> PointsHistoryResponse:
    """Return total points balance and recent ledger entries for a user."""
    total_points = get_user_total_points(db, user.id)
    entries = list(
        db.scalars(
            select(PointsLedger)
            .where(PointsLedger.user_id == user.id)
            .order_by(PointsLedger.created_at.desc(), PointsLedger.id.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )
    return PointsHistoryResponse(
        total_points=total_points,
        entries=[PointsLedgerEntryResponse.model_validate(entry) for entry in entries],
    )


def build_monthly_routine_status(
    db: Session,
    user: User,
    *,
    today: date | None = None,
) -> MonthlyRoutineStatusResponse:
    """Compute the user's current-month budget routine standing and previous-month award state."""
    current_day = today or datetime.now(UTC).date()
    current_month = _month_start(current_day)
    previous_month = _previous_month_start(current_day)
    next_month = _next_month_start(current_month)

    budgets = list(
        db.scalars(
            select(MonthlyBudget).where(
                MonthlyBudget.user_id == user.id,
                MonthlyBudget.month == RECURRING_BUDGET_MONTH,
            )
        ).all()
    )
    defined_budgets_count = len(budgets)
    has_defined_budgets = defined_budgets_count > 0

    tx_count = int(
        db.scalar(
            select(func.count(Transaction.id)).where(
                Transaction.user_id == user.id,
                Transaction.transaction_date >= current_month,
                Transaction.transaction_date < next_month,
            )
        )
        or 0
    )
    has_transactions = tx_count > 0

    spending_rows = db.execute(
        select(Transaction.category_id, func.coalesce(func.sum(Transaction.amount), 0))
        .where(
            Transaction.user_id == user.id,
            Transaction.transaction_date >= current_month,
            Transaction.transaction_date < next_month,
        )
        .group_by(Transaction.category_id)
    ).all()
    spending_map = {category_id: Decimal(total) for category_id, total in spending_rows}

    total_limit = Decimal("0.00")
    total_spent = Decimal("0.00")
    all_categories_within_budget = True

    for budget in budgets:
        spent = spending_map.get(budget.category_id, Decimal("0.00"))
        total_limit += budget.limit_amount
        total_spent += spent
        if spent > budget.limit_amount:
            all_categories_within_budget = False

    overall_percentage = (
        round(float((total_spent / total_limit) * Decimal("100")), 1)
        if total_limit > Decimal("0.00")
        else 0.0
    )
    is_within_budget = has_defined_budgets and all_categories_within_budget

    previous_awarded = (
        db.scalar(
            select(PointsLedger.id).where(
                PointsLedger.user_id == user.id,
                PointsLedger.reason == PointsReason.MONTHLY_BUDGET,
                PointsLedger.period_month == previous_month,
            )
        )
        is not None
    )

    return MonthlyRoutineStatusResponse(
        current_month=current_month,
        previous_month=previous_month,
        has_defined_budgets=has_defined_budgets,
        defined_budgets_count=defined_budgets_count,
        has_transactions_this_month=has_transactions,
        is_within_budget=is_within_budget,
        total_budget_limit=total_limit.quantize(Decimal("0.01")),
        total_budget_spent=total_spent.quantize(Decimal("0.01")),
        overall_budget_percentage=overall_percentage,
        reward_points=MONTHLY_BUDGET_REWARD_POINTS,
        previous_month_awarded=previous_awarded,
    )


def _build_next_badge_milestone(
    total_points: int,
    badges: list[BadgeProgressResponse],
) -> NextBadgeMilestoneResponse:
    point_badges = sorted(
        [badge for badge in badges if badge.criteria_type == BadgeCriteria.POINTS],
        key=lambda badge: badge.criteria_value,
    )
    track_max = max([MILESTONE_TRACK_MAX_POINTS] + [badge.criteria_value for badge in point_badges])

    next_badge = next((badge for badge in point_badges if not badge.is_unlocked), None)
    if next_badge is None:
        highest = point_badges[-1] if point_badges else None
        target = highest.criteria_value if highest is not None else track_max
        return NextBadgeMilestoneResponse(
            badge_id=highest.id if highest is not None else None,
            badge_name=highest.name if highest is not None else None,
            target_points=target,
            current_points=total_points,
            points_to_go=0,
            progress_percentage=100.0,
            track_max_points=track_max,
        )

    points_to_go = max(0, next_badge.criteria_value - total_points)
    progress_pct = round(
        min(100.0, max(0.0, (total_points / next_badge.criteria_value) * 100.0)),
        1,
    )
    return NextBadgeMilestoneResponse(
        badge_id=next_badge.id,
        badge_name=next_badge.name,
        target_points=next_badge.criteria_value,
        current_points=total_points,
        points_to_go=points_to_go,
        progress_percentage=progress_pct,
        track_max_points=track_max,
    )


def get_gamification_overview(
    db: Session,
    user: User,
    *,
    now_utc: datetime | None = None,
) -> GamificationOverviewResponse:
    """Evaluate active challenges/badges and return the aggregated gamification overview."""
    now = _ensure_utc(now_utc)
    evaluate_user_challenges(db, user, now_utc=now)
    badges = list_user_badges(db, user)
    db.commit()

    total_points = get_user_total_points(db, user.id)
    participations = list(
        db.scalars(
            select(UserChallenge)
            .options(joinedload(UserChallenge.challenge).joinedload(Challenge.category))
            .where(UserChallenge.user_id == user.id)
            .order_by(UserChallenge.started_at.desc(), UserChallenge.id.desc())
        )
        .unique()
        .all()
    )

    active_challenges: list[UserChallengeResponse] = []
    past_challenges: list[UserChallengeResponse] = []
    completed_count = 0

    for participation in participations:
        serialized = to_user_challenge_response(db, participation, now_utc=now)
        if participation.status == ChallengeStatus.ACTIVE:
            active_challenges.append(serialized)
        else:
            past_challenges.append(serialized)
            if participation.status == ChallengeStatus.COMPLETED:
                completed_count += 1

    explore_challenges = [
        item for item in list_available_challenges(db, user, today=now.date()) if not item.is_joined
    ]
    monthly_routine = build_monthly_routine_status(db, user, today=now.date())
    next_badge_milestone = _build_next_badge_milestone(total_points, badges)

    return GamificationOverviewResponse(
        total_points=total_points,
        current_streak_days=int(user.current_streak_days or 0),
        last_activity_date=user.last_activity_date,
        completed_challenges_count=completed_count,
        next_badge_milestone=next_badge_milestone,
        active_challenges=active_challenges,
        past_challenges=past_challenges,
        monthly_routine=monthly_routine,
        explore_challenges=explore_challenges,
        badges=badges,
    )


def _assert_challenge_manage_access(actor: User, challenge: Challenge) -> None:
    if actor.role != UserRole.ADMIN and challenge.created_by != actor.id:
        raise ChallengeForbiddenError("You do not have permission to manage this challenge.")


def _settle_challenge_participations(
    db: Session,
    challenge: Challenge,
    *,
    now_utc: datetime,
    force_complete: bool = False,
) -> int:
    """Evaluate active participations for a challenge and settle completed/failed states."""
    active_participations = [
        uc for uc in challenge.user_challenges if uc.status == ChallengeStatus.ACTIVE
    ]
    if not active_participations:
        return 0

    settled_count = 0
    users_for_badges: dict[int, User] = {}

    for uc in active_participations:
        spent = _compute_challenge_spending(
            db,
            user_id=uc.user_id,
            category_id=challenge.category_id,
            started_at=uc.started_at,
            ends_at=uc.ends_at,
        )
        if spent > challenge.max_amount:
            uc.status = ChallengeStatus.FAILED
            uc.finished_at = now_utc
            settled_count += 1
        elif force_complete or now_utc >= _ensure_utc(uc.ends_at):
            uc.status = ChallengeStatus.COMPLETED
            uc.finished_at = now_utc
            award_points(
                db,
                user_id=uc.user_id,
                points_delta=challenge.points_reward,
                reason=PointsReason.CHALLENGE_COMPLETED,
                user_challenge_id=uc.id,
                note=f"Completed challenge: {challenge.title}",
            )
            settled_count += 1
            if uc.user is not None:
                users_for_badges[uc.user_id] = uc.user

    if settled_count > 0:
        db.flush()
    for completed_user in users_for_badges.values():
        evaluate_and_award_badges(db, completed_user)

    return settled_count


def _build_managed_challenge_item(
    challenge: Challenge,
    *,
    today: date,
) -> ManagedChallengeItemResponse:
    participations = sorted(
        challenge.user_challenges,
        key=lambda uc: (_ensure_utc(uc.started_at), uc.id),
        reverse=True,
    )
    on_track_count = sum(1 for uc in participations if uc.status == ChallengeStatus.ACTIVE)
    completed_count = sum(1 for uc in participations if uc.status == ChallengeStatus.COMPLETED)
    failed_count = sum(1 for uc in participations if uc.status == ChallengeStatus.FAILED)

    previews = [
        ChallengeParticipantPreviewResponse(
            user_id=uc.user_id,
            display_name=uc.user.display_name if uc.user is not None else f"Student #{uc.user_id}",
        )
        for uc in participations[:3]
    ]

    return ManagedChallengeItemResponse(
        id=challenge.id,
        created_by=challenge.created_by,
        title=challenge.title,
        description=challenge.description,
        category_id=challenge.category_id,
        category_name=challenge.category.name if challenge.category is not None else None,
        max_amount=challenge.max_amount,
        duration_days=challenge.duration_days,
        available_from=challenge.available_from,
        available_until=challenge.available_until,
        points_reward=challenge.points_reward,
        is_active=challenge.is_active,
        filter_tag=derive_challenge_filter_tag(challenge),
        status=derive_managed_challenge_status(challenge, today=today),
        participants_count=len(participations),
        on_track_count=on_track_count,
        completed_count=completed_count,
        failed_count=failed_count,
        participant_previews=previews,
        created_at=challenge.created_at,
    )


def get_moderator_challenges_overview(
    db: Session,
    moderator: User,
    *,
    status_filter: ManagedChallengeStatus | None = None,
    now_utc: datetime | None = None,
) -> ModeratorChallengesOverviewResponse:
    """Return KPI stats and all challenges created by the current moderator."""
    now = _ensure_utc(now_utc)
    today = now.date()
    week_cutoff = now - timedelta(days=7)

    challenges = list(
        db.scalars(
            select(Challenge)
            .options(
                joinedload(Challenge.category),
                joinedload(Challenge.user_challenges).joinedload(UserChallenge.user),
            )
            .where(Challenge.created_by == moderator.id)
            .order_by(Challenge.created_at.desc(), Challenge.id.desc())
        )
        .unique()
        .all()
    )

    any_settled = False
    for challenge in challenges:
        if _settle_challenge_participations(db, challenge, now_utc=now, force_complete=False) > 0:
            any_settled = True
    if any_settled:
        db.commit()

    unique_participants: set[int] = set()
    new_this_week: set[int] = set()
    total_completed = 0
    total_failed = 0
    active_count = 0
    upcoming_count = 0
    completed_challenges_count = 0

    all_items: list[ManagedChallengeItemResponse] = []
    for challenge in challenges:
        item = _build_managed_challenge_item(challenge, today=today)
        all_items.append(item)

        if item.status == "active":
            active_count += 1
        elif item.status == "upcoming":
            upcoming_count += 1
        else:
            completed_challenges_count += 1

        for uc in challenge.user_challenges:
            unique_participants.add(uc.user_id)
            if _ensure_utc(uc.started_at) >= week_cutoff:
                new_this_week.add(uc.user_id)
            if uc.status == ChallengeStatus.COMPLETED:
                total_completed += 1
            elif uc.status == ChallengeStatus.FAILED:
                total_failed += 1

    total_finished = total_completed + total_failed
    completion_rate = round((total_completed / total_finished) * 100) if total_finished > 0 else 0

    status_priority: dict[ManagedChallengeStatus, int] = {
        "active": 0,
        "upcoming": 1,
        "completed": 2,
    }
    sorted_items = sorted(
        all_items,
        key=lambda item: (status_priority[item.status], -item.id),
    )
    filtered_items = (
        [item for item in sorted_items if item.status == status_filter]
        if status_filter is not None
        else sorted_items
    )

    summary = ModeratorChallengesSummaryResponse(
        active_challenges_count=active_count,
        total_participants_count=len(unique_participants),
        new_participants_this_week=len(new_this_week),
        completion_rate=completion_rate,
        all_count=len(all_items),
        active_count=active_count,
        upcoming_count=upcoming_count,
        completed_count=completed_challenges_count,
    )
    return ModeratorChallengesOverviewResponse(summary=summary, challenges=filtered_items)


def _load_managed_challenge(db: Session, challenge_id: int) -> Challenge:
    challenge = db.scalar(
        select(Challenge)
        .options(
            joinedload(Challenge.category),
            joinedload(Challenge.user_challenges).joinedload(UserChallenge.user),
        )
        .where(Challenge.id == challenge_id)
    )
    if challenge is None:
        raise ChallengeNotFoundError("Challenge not found.")
    return challenge


def get_managed_challenge_detail(
    db: Session,
    moderator: User,
    challenge_id: int,
    *,
    now_utc: datetime | None = None,
) -> ManagedChallengeDetailResponse:
    """Return full details and participant breakdown for a moderator's challenge."""
    now = _ensure_utc(now_utc)
    challenge = _load_managed_challenge(db, challenge_id)
    _assert_challenge_manage_access(moderator, challenge)

    if _settle_challenge_participations(db, challenge, now_utc=now, force_complete=False) > 0:
        db.commit()

    base_item = _build_managed_challenge_item(challenge, today=now.date())
    participants: list[ChallengeParticipantDetailResponse] = []
    ordered_participations = sorted(
        challenge.user_challenges,
        key=lambda uc: (_ensure_utc(uc.started_at), uc.id),
        reverse=True,
    )
    for uc in ordered_participations:
        serialized = to_user_challenge_response(db, uc, now_utc=now)
        participants.append(
            ChallengeParticipantDetailResponse(
                id=uc.id,
                user_id=uc.user_id,
                display_name=(
                    uc.user.display_name if uc.user is not None else f"Student #{uc.user_id}"
                ),
                email=uc.user.email if uc.user is not None else "",
                status=serialized.status,
                started_at=serialized.started_at,
                ends_at=serialized.ends_at,
                finished_at=serialized.finished_at,
                elapsed_days=serialized.elapsed_days,
                remaining_days=serialized.remaining_days,
                spent_amount=serialized.spent_amount,
                progress_percentage=serialized.progress_percentage,
            )
        )

    return ManagedChallengeDetailResponse(
        **base_item.model_dump(),
        participants=participants,
    )


def update_challenge(
    db: Session,
    moderator: User,
    challenge_id: int,
    payload: ChallengeUpdateRequest,
    *,
    now_utc: datetime | None = None,
) -> ManagedChallengeItemResponse:
    """Update an existing challenge owned by the moderator."""
    now = _ensure_utc(now_utc)
    challenge = _load_managed_challenge(db, challenge_id)
    _assert_challenge_manage_access(moderator, challenge)

    provided_fields = payload.model_fields_set

    if "category_id" in provided_fields:
        if payload.category_id is not None:
            _validate_challenge_category(db, payload.category_id)
        challenge.category_id = payload.category_id

    if "title" in provided_fields and payload.title is not None:
        challenge.title = payload.title
    if "description" in provided_fields:
        challenge.description = payload.description
    if "max_amount" in provided_fields and payload.max_amount is not None:
        if payload.max_amount < Decimal("0.00"):
            raise InvalidChallengeDataError("max_amount must be non-negative.")
        challenge.max_amount = payload.max_amount
    if "duration_days" in provided_fields and payload.duration_days is not None:
        if payload.duration_days <= 0:
            raise InvalidChallengeDataError("duration_days must be greater than zero.")
        challenge.duration_days = payload.duration_days
    if "points_reward" in provided_fields and payload.points_reward is not None:
        if payload.points_reward <= 0:
            raise InvalidChallengeDataError("points_reward must be greater than zero.")
        challenge.points_reward = payload.points_reward
    if "is_active" in provided_fields and payload.is_active is not None:
        challenge.is_active = payload.is_active

    next_from = (
        payload.available_from
        if "available_from" in provided_fields and payload.available_from is not None
        else challenge.available_from
    )
    next_until = (
        payload.available_until
        if "available_until" in provided_fields and payload.available_until is not None
        else challenge.available_until
    )
    if next_until < next_from:
        raise InvalidChallengeDataError("available_until must be on or after available_from.")
    challenge.available_from = next_from
    challenge.available_until = next_until

    db.commit()
    refreshed = _load_managed_challenge(db, challenge.id)
    return _build_managed_challenge_item(refreshed, today=now.date())


def end_challenge_early(
    db: Session,
    moderator: User,
    challenge_id: int,
    *,
    now_utc: datetime | None = None,
) -> ManagedChallengeItemResponse:
    """End an active or upcoming challenge early and settle active participants."""
    now = _ensure_utc(now_utc)
    today = now.date()
    challenge = _load_managed_challenge(db, challenge_id)
    _assert_challenge_manage_access(moderator, challenge)

    challenge.is_active = False
    if challenge.available_from <= today < challenge.available_until:
        challenge.available_until = today

    _settle_challenge_participations(db, challenge, now_utc=now, force_complete=True)
    db.commit()

    refreshed = _load_managed_challenge(db, challenge.id)
    return _build_managed_challenge_item(refreshed, today=today)


def delete_challenge(
    db: Session,
    moderator: User,
    challenge_id: int,
) -> None:
    """Delete a challenge owned by the moderator if no students have enrolled yet."""
    challenge = _load_managed_challenge(db, challenge_id)
    _assert_challenge_manage_access(moderator, challenge)

    if challenge.user_challenges:
        raise ChallengeHasParticipantsError(
            "Cannot delete a challenge that already has participants. End it early instead."
        )

    db.delete(challenge)
    db.commit()
