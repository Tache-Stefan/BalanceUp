from typing import Literal
from uuid import uuid4

from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password, verify_password
from app.models.consultation import ConsultationRequest
from app.models.content import Article
from app.models.enums import UserRole
from app.models.finance import Category, MonthlyBudget, SavingsGoal, Transaction
from app.models.gamification import Challenge, PointsLedger, UserBadge, UserChallenge
from app.models.user import ModeratorProfile, User
from app.schemas.auth import (
    AccountUpdateRequest,
    ChangePasswordRequest,
    DeleteAccountRequest,
    UserLoginRequest,
    UserRegisterRequest,
)


class EmailAlreadyRegisteredError(Exception):
    """Raised when attempting to register with an email that is already in use."""


class InvalidCredentialsError(Exception):
    """Raised when login credentials do not match an existing user."""


class InvalidCurrentPasswordError(Exception):
    """Raised when the provided current password does not match the user's password."""


class InactiveUserError(Exception):
    """Raised when an inactive user attempts to authenticate."""


def get_user_by_email(db: Session, email: str) -> User | None:
    """Look up a user by email address (case-insensitive)."""
    normalized = email.strip().lower()
    stmt = select(User).where(func.lower(User.email) == normalized)
    return db.scalar(stmt)


def get_user_by_id(db: Session, user_id: int) -> User | None:
    """Look up a user by primary key."""
    return db.get(User, user_id)


def register_user(db: Session, payload: UserRegisterRequest) -> tuple[User, str]:
    """Register a new standard user account and return the created user and JWT token."""
    if get_user_by_email(db, payload.email) is not None:
        raise EmailAlreadyRegisteredError("An account with this email already exists.")

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        display_name=payload.display_name,
        role=UserRole.USER,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise EmailAlreadyRegisteredError("An account with this email already exists.") from exc

    db.refresh(user)
    access_token = create_access_token(user_id=user.id, role=user.role)
    return user, access_token


def authenticate_user(db: Session, payload: UserLoginRequest) -> tuple[User, str]:
    """Validate login credentials and return the authenticated user and JWT token."""
    user = get_user_by_email(db, payload.email)
    if user is None or not verify_password(payload.password, user.password_hash):
        raise InvalidCredentialsError("Invalid email or password.")

    if not user.is_active:
        raise InactiveUserError("This account is inactive.")

    access_token = create_access_token(user_id=user.id, role=user.role)
    return user, access_token


def update_account_profile(
    db: Session,
    user: User,
    payload: AccountUpdateRequest,
) -> User:
    """Update editable account profile fields for the authenticated user."""
    user.display_name = payload.display_name
    db.commit()
    db.refresh(user)
    return user


def change_user_password(
    db: Session,
    user: User,
    payload: ChangePasswordRequest,
) -> None:
    """Verify current password and update the user's password hash."""
    if not verify_password(payload.current_password, user.password_hash):
        raise InvalidCurrentPasswordError("Current password is incorrect.")

    user.password_hash = hash_password(payload.new_password)
    db.commit()


def _has_restricted_account_references(db: Session, user_id: int) -> bool:
    checks = (
        select(Challenge.id).where(Challenge.created_by == user_id).limit(1),
        select(Article.id).where(Article.author_id == user_id).limit(1),
        select(ConsultationRequest.id)
        .where(
            or_(
                ConsultationRequest.user_id == user_id,
                ConsultationRequest.moderator_id == user_id,
            )
        )
        .limit(1),
        select(ModeratorProfile.user_id).where(ModeratorProfile.verified_by == user_id).limit(1),
    )
    return any(db.scalar(stmt) is not None for stmt in checks)


def delete_or_deactivate_account(
    db: Session,
    user: User,
    payload: DeleteAccountRequest,
) -> tuple[Literal["deleted", "deactivated"], str]:
    """Delete an account cleanly, or deactivate and anonymize it when restricted links exist."""
    if not verify_password(payload.password, user.password_hash):
        raise InvalidCurrentPasswordError("Password is incorrect.")

    user_id = user.id
    # Remove personal finance records first so RESTRICT category FKs never block cleanup.
    db.execute(delete(Transaction).where(Transaction.user_id == user_id))
    db.execute(delete(MonthlyBudget).where(MonthlyBudget.user_id == user_id))
    db.execute(delete(SavingsGoal).where(SavingsGoal.user_id == user_id))
    db.execute(delete(Category).where(Category.user_id == user_id))

    if _has_restricted_account_references(db, user_id):
        user.is_active = False
        user.display_name = f"Deleted User #{user_id}"
        user.email = f"deleted-{user_id}-{uuid4().hex[:8]}@deleted.balanceup.local"
        user.password_hash = hash_password(uuid4().hex)
        user.current_streak_days = 0
        user.last_activity_date = None
        if user.moderator_profile is not None:
            user.moderator_profile.is_listed = False
            user.moderator_profile.bio = None
            user.moderator_profile.availability_notes = None
        db.commit()
        return (
            "deactivated",
            "Your account has been deactivated and anonymized, and your personal financial records "
            "were removed.",
        )

    db.execute(delete(PointsLedger).where(PointsLedger.user_id == user_id))
    db.execute(delete(UserChallenge).where(UserChallenge.user_id == user_id))
    db.execute(delete(UserBadge).where(UserBadge.user_id == user_id))
    db.execute(delete(ModeratorProfile).where(ModeratorProfile.user_id == user_id))
    db.delete(user)
    db.commit()
    return ("deleted", "Your account and all associated data have been permanently deleted.")
