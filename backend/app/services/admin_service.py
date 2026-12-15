import csv
from datetime import UTC, date, datetime
import io
import math

from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session, joinedload

from app.models.enums import BadgeCriteria, CategoryType, UserRole, VerificationStatus
from app.models.finance import Category, MonthlyBudget, Transaction
from app.models.gamification import Badge, PointsLedger, UserChallenge
from app.models.user import AdvisorApplicationAttachment, ModeratorProfile, User
from app.schemas.admin import (
    AdminBadgeRuleItem,
    AdminCategoryCreateRequest,
    AdminCategoryResponse,
    AdminCategoryUpdateRequest,
    AdminGamificationRulesResponse,
    AdminGamificationRulesUpdateRequest,
    AdminModeratorProfileSummary,
    AdminPlatformStatsResponse,
    AdminUserItemResponse,
    AdminUserListResponse,
    AdminUserUpdateRequest,
)
from app.services import gamification_service


class AdminResourceNotFoundError(Exception):
    """Raised when a target user, profile, or category cannot be found."""


class AdminConflictError(Exception):
    """Raised when an admin operation violates a uniqueness constraint."""


class AdminOperationNotAllowedError(Exception):
    """Raised when an admin attempts a disallowed self-destructive action."""


_reward_rules_state: dict[str, int] = {
    "monthly_budget_reward_points": gamification_service.MONTHLY_BUDGET_REWARD_POINTS,
    "weekly_challenge_reward_points": 20,
}


def _month_bounds(ref_date: date) -> tuple[date, date, date]:
    current_start = date(ref_date.year, ref_date.month, 1)
    if ref_date.month == 12:
        next_start = date(ref_date.year + 1, 1, 1)
    else:
        next_start = date(ref_date.year, ref_date.month + 1, 1)

    if ref_date.month == 1:
        prev_start = date(ref_date.year - 1, 12, 1)
    else:
        prev_start = date(ref_date.year, ref_date.month - 1, 1)

    return prev_start, current_start, next_start


def get_platform_stats(db: Session) -> AdminPlatformStatsResponse:
    """Compute aggregated platform statistics for the Admin Control Center (F8)."""
    total_users = int(db.scalar(select(func.count(User.id))) or 0)
    active_users = int(db.scalar(select(func.count(User.id)).where(User.is_active.is_(True))) or 0)
    suspended_users = total_users - active_users

    student_count = int(
        db.scalar(select(func.count(User.id)).where(User.role == UserRole.USER)) or 0
    )
    moderator_count = int(
        db.scalar(select(func.count(User.id)).where(User.role == UserRole.MODERATOR)) or 0
    )
    admin_count = int(
        db.scalar(select(func.count(User.id)).where(User.role == UserRole.ADMIN)) or 0
    )
    pending_moderators_count = int(
        db.scalar(
            select(func.count(ModeratorProfile.user_id)).where(
                ModeratorProfile.verification_status == VerificationStatus.PENDING
            )
        )
        or 0
    )

    total_transactions = int(db.scalar(select(func.count(Transaction.id))) or 0)
    prev_start, current_start, next_start = _month_bounds(datetime.now(UTC).date())
    transactions_this_month = int(
        db.scalar(
            select(func.count(Transaction.id)).where(
                Transaction.transaction_date >= current_start,
                Transaction.transaction_date < next_start,
            )
        )
        or 0
    )
    transactions_prev_month = int(
        db.scalar(
            select(func.count(Transaction.id)).where(
                Transaction.transaction_date >= prev_start,
                Transaction.transaction_date < current_start,
            )
        )
        or 0
    )
    if transactions_prev_month > 0:
        transactions_growth_pct = round(
            ((transactions_this_month - transactions_prev_month) / transactions_prev_month) * 100
        )
    elif transactions_this_month > 0:
        transactions_growth_pct = 100
    else:
        transactions_growth_pct = 0

    active_streaks_count = int(
        db.scalar(
            select(func.count(User.id)).where(
                User.is_active.is_(True),
                User.current_streak_days > 0,
            )
        )
        or 0
    )

    engaged_user_ids = set(
        db.scalars(
            select(User.id).where(
                User.is_active.is_(True),
                User.current_streak_days > 0,
            )
        ).all()
    )
    engaged_user_ids.update(db.scalars(select(UserChallenge.user_id).distinct()).all())
    engaged_user_ids.update(db.scalars(select(PointsLedger.user_id).distinct()).all())

    participation_pct = (
        min(100, round((len(engaged_user_ids) / active_users) * 100)) if active_users > 0 else 0
    )

    return AdminPlatformStatsResponse(
        total_users=total_users,
        active_users=active_users,
        suspended_users=suspended_users,
        student_count=student_count,
        moderator_count=moderator_count,
        admin_count=admin_count,
        pending_moderators_count=pending_moderators_count,
        total_transactions=total_transactions,
        transactions_this_month=transactions_this_month,
        transactions_growth_pct=transactions_growth_pct,
        active_streaks_count=active_streaks_count,
        gamification_participation_pct=participation_pct,
    )


def _to_admin_user_item(user: User) -> AdminUserItemResponse:
    profile = (
        AdminModeratorProfileSummary.model_validate(user.moderator_profile)
        if user.moderator_profile is not None
        else None
    )
    return AdminUserItemResponse(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=user.role,
        is_active=user.is_active,
        current_streak_days=user.current_streak_days,
        created_at=user.created_at,
        moderator_profile=profile,
    )


def list_users(
    db: Session,
    *,
    role: UserRole | None = None,
    status_filter: str | None = None,
    verification_status: VerificationStatus | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int = 6,
) -> AdminUserListResponse:
    """List platform users with filtering, search, and pagination (F22)."""
    base_stmt = select(User).options(
        joinedload(User.moderator_profile).joinedload(ModeratorProfile.attachments)
    )
    count_stmt = select(func.count(User.id))

    if verification_status is not None:
        base_stmt = base_stmt.join(ModeratorProfile, ModeratorProfile.user_id == User.id).where(
            ModeratorProfile.verification_status == verification_status
        )
        count_stmt = count_stmt.join(ModeratorProfile, ModeratorProfile.user_id == User.id).where(
            ModeratorProfile.verification_status == verification_status
        )

    if role is not None:
        base_stmt = base_stmt.where(User.role == role)
        count_stmt = count_stmt.where(User.role == role)

    if status_filter == "active":
        base_stmt = base_stmt.where(User.is_active.is_(True))
        count_stmt = count_stmt.where(User.is_active.is_(True))
    elif status_filter == "suspended":
        base_stmt = base_stmt.where(User.is_active.is_(False))
        count_stmt = count_stmt.where(User.is_active.is_(False))

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        cond = or_(User.display_name.ilike(pattern), User.email.ilike(pattern))
        base_stmt = base_stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int(db.scalar(count_stmt) or 0)
    total_pages = max(1, math.ceil(total / page_size))
    safe_page = min(max(1, page), total_pages)
    offset = (safe_page - 1) * page_size

    users = (
        db.scalars(
            base_stmt.order_by(User.created_at.desc(), User.id.desc())
            .offset(offset)
            .limit(page_size)
        )
        .unique()
        .all()
    )

    return AdminUserListResponse(
        items=[_to_admin_user_item(user) for user in users],
        total=total,
        page=safe_page,
        page_size=page_size,
        total_pages=total_pages,
    )


def update_user_account(
    db: Session,
    current_admin: User,
    user_id: int,
    payload: AdminUserUpdateRequest,
) -> AdminUserItemResponse:
    """Update a user's role or active/suspended status (F22)."""
    target = db.scalar(
        select(User)
        .options(joinedload(User.moderator_profile).joinedload(ModeratorProfile.attachments))
        .where(User.id == user_id)
    )
    if target is None:
        raise AdminResourceNotFoundError("User account not found.")

    if target.id == current_admin.id:
        if payload.is_active is False:
            raise AdminOperationNotAllowedError("Administrators cannot suspend their own account.")
        if payload.role is not None and payload.role != UserRole.ADMIN:
            raise AdminOperationNotAllowedError("Administrators cannot remove their own role.")

    if payload.role is not None:
        target.role = payload.role
    if payload.is_active is not None:
        target.is_active = payload.is_active

    db.commit()
    db.refresh(target)
    return _to_admin_user_item(target)


def review_moderator_verification(
    db: Session,
    current_admin: User,
    user_id: int,
    decision: str,
) -> AdminUserItemResponse:
    """Approve or reject a specialist's moderator accreditation profile (F22)."""
    target = db.scalar(
        select(User)
        .options(joinedload(User.moderator_profile).joinedload(ModeratorProfile.attachments))
        .where(User.id == user_id)
    )
    if target is None or target.moderator_profile is None:
        raise AdminResourceNotFoundError("Moderator accreditation request not found.")

    profile = target.moderator_profile
    now = datetime.now(UTC)
    if decision == "approved":
        profile.verification_status = VerificationStatus.APPROVED
        profile.verified_by = current_admin.id
        profile.verified_at = now
        if target.role != UserRole.ADMIN:
            target.role = UserRole.MODERATOR
    else:
        profile.verification_status = VerificationStatus.REJECTED
        profile.verified_by = current_admin.id
        profile.verified_at = now

    db.commit()
    db.refresh(target)
    return _to_admin_user_item(target)


def get_advisor_application_attachment(
    db: Session,
    user_id: int,
    attachment_id: int,
) -> AdvisorApplicationAttachment:
    """Retrieve a submitted advisor application attachment for admin inspection."""
    attachment = db.scalar(
        select(AdvisorApplicationAttachment).where(
            AdvisorApplicationAttachment.id == attachment_id,
            AdvisorApplicationAttachment.user_id == user_id,
        )
    )
    if attachment is None:
        raise AdminResourceNotFoundError("Advisor application attachment not found.")
    return attachment


def list_global_categories(
    db: Session,
    *,
    category_type: CategoryType | None = None,
    include_inactive: bool = True,
) -> list[AdminCategoryResponse]:
    """List global platform categories managed by administrators (F7)."""
    stmt = select(Category).where(Category.user_id.is_(None))
    if category_type is not None:
        stmt = stmt.where(Category.type == category_type)
    if not include_inactive:
        stmt = stmt.where(Category.is_active.is_(True))
    stmt = stmt.order_by(Category.is_active.desc(), Category.name.asc())
    categories = db.scalars(stmt).all()
    return [AdminCategoryResponse.model_validate(cat) for cat in categories]


def create_global_category(
    db: Session,
    payload: AdminCategoryCreateRequest,
) -> AdminCategoryResponse:
    """Create a new global category (F7)."""
    existing = db.scalar(
        select(Category.id).where(
            Category.user_id.is_(None),
            Category.type == payload.type,
            func.lower(Category.name) == payload.name.lower(),
        )
    )
    if existing is not None:
        raise AdminConflictError(
            f"Global {payload.type.value} category '{payload.name}' already exists."
        )

    category = Category(
        user_id=None,
        name=payload.name,
        type=payload.type,
        is_active=True,
    )
    db.add(category)
    db.commit()
    db.refresh(category)
    return AdminCategoryResponse.model_validate(category)


FALLBACK_OTHER_CATEGORY_NAMES: dict[CategoryType, str] = {
    CategoryType.EXPENSE: "Other Expense",
    CategoryType.INCOME: "Other Income",
}
_PROTECTED_OTHER_CATEGORY_LOWER_NAMES: frozenset[str] = frozenset(
    {"other", "other expense", "other income"}
)


def is_protected_other_category(category: Category) -> bool:
    """Return True if the category is a protected global 'Other' fallback category."""
    return (
        category.user_id is None
        and category.name.strip().lower() in _PROTECTED_OTHER_CATEGORY_LOWER_NAMES
    )


def _get_or_create_other_category(db: Session, category_type: CategoryType) -> Category:
    """Locate (or create) the active global fallback 'Other' category for the given type."""
    fallback_name = FALLBACK_OTHER_CATEGORY_NAMES[category_type]
    other = db.scalar(
        select(Category).where(
            Category.user_id.is_(None),
            Category.type == category_type,
            func.lower(Category.name) == fallback_name.lower(),
        )
    )
    if other is None:
        other = db.scalar(
            select(Category).where(
                Category.user_id.is_(None),
                Category.type == category_type,
                func.lower(Category.name) == "other",
            )
        )
    if other is None:
        other = Category(
            user_id=None,
            name=fallback_name,
            type=category_type,
            is_active=True,
        )
        db.add(other)
        db.flush()
    elif not other.is_active:
        other.is_active = True
        db.flush()
    return other


def _reassign_transactions_to_other(db: Session, category: Category) -> Category:
    """Reassign all user transactions using ``category`` to the matching 'Other' category."""
    other_category = _get_or_create_other_category(db, category.type)
    if other_category.id != category.id:
        db.execute(
            update(Transaction)
            .where(Transaction.category_id == category.id)
            .values(category_id=other_category.id, updated_at=datetime.now(UTC))
        )
    return other_category


def update_global_category(
    db: Session,
    category_id: int,
    payload: AdminCategoryUpdateRequest,
) -> AdminCategoryResponse:
    """Rename or toggle active state for a global category (F7)."""
    category = db.scalar(
        select(Category).where(Category.id == category_id, Category.user_id.is_(None))
    )
    if category is None:
        raise AdminResourceNotFoundError("Global category not found.")

    if is_protected_other_category(category):
        if payload.is_active is False:
            raise AdminOperationNotAllowedError(
                f"Global category '{category.name}' cannot be archived or deleted."
            )
        if payload.name is not None and payload.name.lower() != category.name.lower():
            raise AdminOperationNotAllowedError(
                f"Global category '{category.name}' cannot be renamed."
            )

    if payload.name is not None and payload.name.lower() != category.name.lower():
        duplicate = db.scalar(
            select(Category.id).where(
                Category.user_id.is_(None),
                Category.type == category.type,
                func.lower(Category.name) == payload.name.lower(),
                Category.id != category.id,
            )
        )
        if duplicate is not None:
            raise AdminConflictError(
                f"Global {category.type.value} category '{payload.name}' already exists."
            )
        category.name = payload.name

    if payload.is_active is False:
        _reassign_transactions_to_other(db, category)
        category.is_active = False
    elif payload.is_active is True:
        category.is_active = True

    db.commit()
    db.refresh(category)
    return AdminCategoryResponse.model_validate(category)


def delete_global_category(db: Session, category_id: int) -> None:
    """Permanently delete a global category and reassign its transactions to 'Other' (F7)."""
    category = db.scalar(
        select(Category).where(Category.id == category_id, Category.user_id.is_(None))
    )
    if category is None:
        raise AdminResourceNotFoundError("Global category not found.")

    if is_protected_other_category(category):
        raise AdminOperationNotAllowedError(
            f"Global category '{category.name}' cannot be archived or deleted."
        )

    other_category = _reassign_transactions_to_other(db, category)

    budgets = list(
        db.scalars(select(MonthlyBudget).where(MonthlyBudget.category_id == category.id)).all()
    )
    for budget in budgets:
        existing_other_budget = db.scalar(
            select(MonthlyBudget.id).where(
                MonthlyBudget.user_id == budget.user_id,
                MonthlyBudget.category_id == other_category.id,
                MonthlyBudget.month == budget.month,
            )
        )
        if existing_other_budget is not None:
            db.delete(budget)
        else:
            budget.category_id = other_category.id

    db.flush()
    db.delete(category)
    db.commit()


def _get_points_tier_badges(db: Session) -> list[Badge]:
    return list(
        db.scalars(
            select(Badge)
            .where(Badge.criteria_type == BadgeCriteria.POINTS)
            .order_by(Badge.criteria_value.asc(), Badge.id.asc())
        ).all()
    )


def get_gamification_rules(db: Session) -> AdminGamificationRulesResponse:
    """Return current reward point settings and persisted badge milestone thresholds (F17)."""
    all_badges = list(
        db.scalars(select(Badge).order_by(Badge.criteria_type.asc(), Badge.criteria_value.asc()))
    )
    point_badges = [b for b in all_badges if b.criteria_type == BadgeCriteria.POINTS]
    bronze = point_badges[0].criteria_value if len(point_badges) >= 1 else 100
    silver = point_badges[1].criteria_value if len(point_badges) >= 2 else 300
    gold = point_badges[2].criteria_value if len(point_badges) >= 3 else 600

    return AdminGamificationRulesResponse(
        monthly_budget_reward_points=_reward_rules_state["monthly_budget_reward_points"],
        weekly_challenge_reward_points=_reward_rules_state["weekly_challenge_reward_points"],
        bronze_points=bronze,
        silver_points=silver,
        gold_points=gold,
        badges=[AdminBadgeRuleItem.model_validate(b) for b in all_badges],
    )


def update_gamification_rules(
    db: Session,
    payload: AdminGamificationRulesUpdateRequest,
) -> AdminGamificationRulesResponse:
    """Persist updated badge point thresholds and reward rules (F17)."""
    _reward_rules_state["monthly_budget_reward_points"] = payload.monthly_budget_reward_points
    _reward_rules_state["weekly_challenge_reward_points"] = payload.weekly_challenge_reward_points
    gamification_service.MONTHLY_BUDGET_REWARD_POINTS = payload.monthly_budget_reward_points
    gamification_service.MILESTONE_TRACK_MAX_POINTS = payload.gold_points

    point_badges = _get_points_tier_badges(db)
    tier_values = (payload.bronze_points, payload.silver_points, payload.gold_points)
    for badge, new_value in zip(point_badges, tier_values):
        badge.criteria_value = new_value

    db.commit()
    return get_gamification_rules(db)


def build_audit_log_csv(db: Session) -> str:
    """Generate a CSV audit snapshot of registered user accounts and governance status."""
    users = (
        db.scalars(select(User).options(joinedload(User.moderator_profile)).order_by(User.id.asc()))
        .unique()
        .all()
    )
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "user_id",
            "display_name",
            "email",
            "role",
            "status",
            "moderator_verification",
            "current_streak_days",
            "registered_at",
        ]
    )
    for user in users:
        verification = (
            user.moderator_profile.verification_status.value
            if user.moderator_profile is not None
            else ""
        )
        writer.writerow(
            [
                user.id,
                user.display_name,
                user.email,
                user.role.value,
                "active" if user.is_active else "suspended",
                verification,
                user.current_streak_days,
                user.created_at.isoformat(),
            ]
        )
    return output.getvalue()
