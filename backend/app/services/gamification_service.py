from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.user import User


class InvalidTimezoneError(Exception):
    """Raised when a client supplies an unrecognized IANA timezone name."""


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


def record_daily_activity(
    db: Session,
    user: User,
    *,
    tz_name: str | None = None,
    activity_date: date | None = None,
) -> User:
    """Atomically update the user's daily activity streak inside the active transaction."""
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
    return target_user
