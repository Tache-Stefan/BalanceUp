from datetime import UTC, date, datetime

import pytest

from app.services.gamification_service import (
    InvalidTimezoneError,
    compute_next_streak,
    resolve_activity_date,
)


def test_compute_next_streak_starts_at_one_on_first_activity() -> None:
    streak, last_date = compute_next_streak(0, None, date(2026, 11, 29))
    assert streak == 1
    assert last_date == date(2026, 11, 29)


def test_compute_next_streak_deduplicates_same_day_activity() -> None:
    streak, last_date = compute_next_streak(4, date(2026, 11, 29), date(2026, 11, 29))
    assert streak == 4
    assert last_date == date(2026, 11, 29)


def test_compute_next_streak_does_not_regress_on_earlier_date() -> None:
    streak, last_date = compute_next_streak(4, date(2026, 11, 29), date(2026, 11, 28))
    assert streak == 4
    assert last_date == date(2026, 11, 29)


def test_compute_next_streak_increments_on_consecutive_day() -> None:
    streak, last_date = compute_next_streak(4, date(2026, 11, 29), date(2026, 11, 30))
    assert streak == 5
    assert last_date == date(2026, 11, 30)


def test_compute_next_streak_resets_to_one_after_missed_day() -> None:
    streak, last_date = compute_next_streak(7, date(2026, 11, 27), date(2026, 11, 29))
    assert streak == 1
    assert last_date == date(2026, 11, 29)


def test_resolve_activity_date_respects_timezone_across_midnight() -> None:
    utc_moment = datetime(2026, 11, 29, 22, 30, tzinfo=UTC)
    assert resolve_activity_date(None, now_utc=utc_moment) == date(2026, 11, 29)
    assert resolve_activity_date("Europe/Bucharest", now_utc=utc_moment) == date(2026, 11, 30)
    assert resolve_activity_date("America/New_York", now_utc=utc_moment) == date(2026, 11, 29)


def test_resolve_activity_date_rejects_unknown_timezone() -> None:
    with pytest.raises(InvalidTimezoneError):
        resolve_activity_date("Mars/Olympus")
