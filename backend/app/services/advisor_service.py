import calendar
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.consultation import ConsultationRequest, Payment
from app.models.enums import ConsultationStatus, PaymentStatus, UserRole, VerificationStatus
from app.models.user import AdvisorApplicationAttachment, ModeratorProfile, User
from app.schemas.advisor import (
    AdvisorApplicationAttachmentResponse,
    AdvisorApplicationResponse,
    AdvisorCatalogItem,
    AdvisorMarketplaceResponse,
    AdvisorProfileUpdateRequest,
    AdvisorReviewCreateRequest,
    AdvisorReviewItem,
    AdvisorReviewReplyRequest,
    EnrollmentPaymentSummary,
    MockPlanPurchaseRequest,
    MockPlanPurchaseResponse,
    ModeratorAdvisorDashboardResponse,
    PlanDurationUnit,
    StudentEnrollmentsResponse,
    StudentPlanEnrollmentItem,
)


class AdvisorNotFoundError(Exception):
    """Raised when an advisor listing or review cannot be found."""


class AdvisorForbiddenError(Exception):
    """Raised when the user does not have permission for the advisor action."""


class AdvisorConflictError(Exception):
    """Raised when a student attempts an invalid or duplicate plan purchase."""


DEFAULT_PLAN_HIGHLIGHTS: list[str] = [
    "Personalized monthly budget architecture based on your income profile",
    "Weekly check-in checklist to keep impulse spending under control",
    "Complete action plan with habit trackers and milestone goals",
]

MAX_APPLICATION_ATTACHMENTS = 5
MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024
ALLOWED_ATTACHMENT_EXTENSIONS: frozenset[str] = frozenset(
    {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".doc", ".docx", ".txt"}
)


def _to_application_response(profile: ModeratorProfile) -> AdvisorApplicationResponse:
    return AdvisorApplicationResponse(
        verification_status=profile.verification_status,
        specialization=profile.specialization,
        experience_years=profile.experience_years,
        accreditation_details=profile.accreditation_details,
        verified_at=profile.verified_at,
        created_at=profile.created_at,
        attachments=[
            AdvisorApplicationAttachmentResponse.model_validate(att) for att in profile.attachments
        ],
    )


def get_my_advisor_application(
    db: Session,
    current_user: User,
) -> AdvisorApplicationResponse | None:
    """Return the authenticated user's advisor application and attachments, if any."""
    profile = db.scalar(
        select(ModeratorProfile)
        .options(joinedload(ModeratorProfile.attachments))
        .where(ModeratorProfile.user_id == current_user.id)
    )
    if profile is None:
        return None
    return _to_application_response(profile)


def submit_advisor_application(
    db: Session,
    current_user: User,
    *,
    accreditation_details: str,
    specialization: str | None = None,
    experience_years: int | None = None,
    files: list[tuple[str, str, bytes]] | None = None,
) -> AdvisorApplicationResponse:
    """Submit (or resubmit after rejection) a user's advisor application with attachments."""
    if current_user.role != UserRole.USER:
        raise AdvisorForbiddenError("Only standard users can apply to become an advisor.")

    cleaned_details = accreditation_details.strip()
    if len(cleaned_details) < 10:
        raise ValueError("Accreditation details must be at least 10 characters.")
    if len(cleaned_details) > 4000:
        raise ValueError("Accreditation details cannot exceed 4,000 characters.")

    cleaned_spec = specialization.strip() if specialization and specialization.strip() else None
    if cleaned_spec is not None and len(cleaned_spec) > 150:
        raise ValueError("Specialization cannot exceed 150 characters.")

    if experience_years is not None and (experience_years < 0 or experience_years > 60):
        raise ValueError("Experience years must be between 0 and 60.")

    uploaded_files = files or []
    if len(uploaded_files) > MAX_APPLICATION_ATTACHMENTS:
        raise ValueError(f"You can attach up to {MAX_APPLICATION_ATTACHMENTS} files per request.")

    validated_attachments: list[AdvisorApplicationAttachment] = []
    for raw_name, raw_content_type, data in uploaded_files:
        safe_name = Path(raw_name or "").name.strip()
        if not safe_name:
            raise ValueError("Every attachment must have a valid filename.")
        ext = Path(safe_name).suffix.lower()
        if ext not in ALLOWED_ATTACHMENT_EXTENSIONS:
            raise ValueError(
                f"Unsupported file type '{ext or safe_name}'. Allowed formats: "
                "PDF, PNG, JPG, WEBP, DOC, DOCX, TXT."
            )
        if len(data) == 0:
            raise ValueError(f"Attachment '{safe_name}' is empty.")
        if len(data) > MAX_ATTACHMENT_BYTES:
            raise ValueError(f"Attachment '{safe_name}' exceeds the 5 MB file size limit.")
        validated_attachments.append(
            AdvisorApplicationAttachment(
                user_id=current_user.id,
                filename=safe_name[:255],
                content_type=(raw_content_type or "application/octet-stream")[:120],
                size_bytes=len(data),
                file_data=data,
            )
        )

    profile = db.scalar(
        select(ModeratorProfile)
        .options(joinedload(ModeratorProfile.attachments))
        .where(ModeratorProfile.user_id == current_user.id)
    )
    if profile is not None:
        if profile.verification_status == VerificationStatus.PENDING:
            raise AdvisorConflictError(
                "You already have a pending advisor application awaiting admin review."
            )
        if profile.verification_status == VerificationStatus.APPROVED:
            raise AdvisorConflictError("Your advisor application has already been approved.")
        profile.accreditation_details = cleaned_details
        profile.specialization = cleaned_spec
        profile.experience_years = experience_years
        profile.verification_status = VerificationStatus.PENDING
        profile.verified_by = None
        profile.verified_at = None
        profile.is_listed = False
        profile.attachments.clear()
        db.flush()
        for attachment in validated_attachments:
            profile.attachments.append(attachment)
    else:
        profile = ModeratorProfile(
            user_id=current_user.id,
            accreditation_details=cleaned_details,
            specialization=cleaned_spec,
            experience_years=experience_years,
            verification_status=VerificationStatus.PENDING,
            is_listed=False,
            attachments=validated_attachments,
        )
        db.add(profile)

    db.commit()
    reloaded = db.scalar(
        select(ModeratorProfile)
        .options(joinedload(ModeratorProfile.attachments))
        .where(ModeratorProfile.user_id == current_user.id)
    )
    assert reloaded is not None
    return _to_application_response(reloaded)


def _normalize_duration_unit(unit: str | None) -> PlanDurationUnit:
    return "months" if unit == "months" else "days"


def _add_plan_duration(starts_at: datetime, value: int, unit: PlanDurationUnit) -> datetime:
    if unit == "months":
        total_months = (starts_at.year * 12 + (starts_at.month - 1)) + value
        target_year = total_months // 12
        target_month = (total_months % 12) + 1
        max_day = calendar.monthrange(target_year, target_month)[1]
        return starts_at.replace(
            year=target_year,
            month=target_month,
            day=min(starts_at.day, max_day),
        )
    return starts_at + timedelta(days=value)


def sync_expired_enrollments(
    db: Session,
    *,
    user_id: int | None = None,
    moderator_id: int | None = None,
    now: datetime | None = None,
) -> int:
    """Transition confirmed enrollments past their ends_at timestamp into completed status."""
    ref_now = now or datetime.now(UTC)
    stmt = select(ConsultationRequest).where(
        ConsultationRequest.status == ConsultationStatus.CONFIRMED,
        ConsultationRequest.ends_at.is_not(None),
        ConsultationRequest.ends_at <= ref_now,
    )
    if user_id is not None:
        stmt = stmt.where(ConsultationRequest.user_id == user_id)
    if moderator_id is not None:
        stmt = stmt.where(ConsultationRequest.moderator_id == moderator_id)

    expired_rows = db.scalars(stmt).all()
    if not expired_rows:
        return 0

    for item in expired_rows:
        item.status = ConsultationStatus.COMPLETED
        item.completed_at = item.ends_at or ref_now

    db.commit()
    return len(expired_rows)


def _serialize_review(request: ConsultationRequest) -> AdvisorReviewItem:
    advisor_user = request.moderator.user if request.moderator else None
    advisor_name = advisor_user.display_name if advisor_user else "Financial Advisor"
    plan_title = (
        request.plan_title_snapshot
        or (
            request.moderator.plan_title
            if request.moderator and request.moderator.plan_title
            else None
        )
        or "Personalized Saving Plan"
    )
    student_name = request.user.display_name if request.user else "Student"
    return AdvisorReviewItem(
        id=request.id,
        advisor_id=request.moderator_id,
        advisor_name=advisor_name,
        plan_title=plan_title,
        student_id=request.user_id,
        student_name=student_name,
        rating=float(request.review_rating or Decimal("5.0")),
        comment=request.review_comment or "",
        created_at=request.review_created_at or request.created_at,
        advisor_reply=request.advisor_reply,
        advisor_replied_at=request.advisor_replied_at,
    )


def _serialize_enrollment(
    request: ConsultationRequest,
    *,
    now: datetime,
) -> StudentPlanEnrollmentItem:
    profile = request.moderator
    advisor_user = profile.user if profile else None
    advisor_name = advisor_user.display_name if advisor_user else "Financial Advisor"

    payments = sorted(
        request.payments,
        key=lambda item: (
            1 if item.status == PaymentStatus.SUCCEEDED else 0,
            item.paid_at or item.created_at,
            item.id,
        ),
        reverse=True,
    )
    latest_payment = payments[0] if payments else None

    plan_title = (
        request.plan_title_snapshot
        or (profile.plan_title if profile and profile.plan_title else None)
        or "Personalized Saving Plan"
    )
    if request.plan_highlights_snapshot is not None:
        highlights = list(request.plan_highlights_snapshot)
    elif profile and profile.plan_highlights:
        highlights = list(profile.plan_highlights)
    else:
        highlights = []

    if request.plan_price_snapshot is not None:
        price = float(request.plan_price_snapshot)
    elif latest_payment is not None:
        price = float(latest_payment.amount)
    elif profile and profile.consultation_price is not None:
        price = float(profile.consultation_price)
    else:
        price = 99.0

    currency = (
        request.plan_currency_snapshot
        or (latest_payment.currency.strip() if latest_payment else None)
        or "RON"
    )
    duration_value = (
        request.plan_duration_value_snapshot
        or (profile.plan_duration_value if profile else None)
        or 30
    )
    duration_unit = _normalize_duration_unit(
        request.plan_duration_unit_snapshot or (profile.plan_duration_unit if profile else None)
    )

    is_active = request.status == ConsultationStatus.CONFIRMED and (
        request.ends_at is None or request.ends_at > now
    )
    can_view_contact = request.status in (
        ConsultationStatus.CONFIRMED,
        ConsultationStatus.COMPLETED,
    )
    advisor_contact = (
        (advisor_user.email if advisor_user else None) or request.moderator_contact
        if can_view_contact
        else None
    )
    effective_starts_at = request.starts_at or (
        request.responded_at or request.created_at
        if request.status in (ConsultationStatus.CONFIRMED, ConsultationStatus.COMPLETED)
        else None
    )
    effective_ends_at = request.ends_at or (
        _add_plan_duration(effective_starts_at, duration_value, duration_unit)
        if effective_starts_at is not None
        and request.status in (ConsultationStatus.CONFIRMED, ConsultationStatus.COMPLETED)
        else None
    )

    payment_summary = (
        EnrollmentPaymentSummary(
            payment_id=latest_payment.id,
            provider=latest_payment.provider,
            provider_payment_id=latest_payment.provider_payment_id,
            amount=float(latest_payment.amount),
            currency=latest_payment.currency.strip(),
            status=latest_payment.status,
            paid_at=latest_payment.paid_at,
        )
        if latest_payment is not None
        else None
    )

    return StudentPlanEnrollmentItem(
        consultation_id=request.id,
        advisor_id=request.moderator_id,
        advisor_name=advisor_name,
        advisor_headline=profile.headline if profile else None,
        advisor_specialization=profile.specialization if profile else None,
        advisor_contact=advisor_contact,
        plan_title=plan_title,
        plan_highlights=highlights,
        price=price,
        currency=currency,
        duration_value=duration_value,
        duration_unit=duration_unit,
        status=request.status,
        is_active=is_active,
        starts_at=effective_starts_at,
        ends_at=effective_ends_at,
        completed_at=request.completed_at,
        created_at=request.created_at,
        user_message=request.message,
        has_reviewed=request.review_rating is not None,
        review_rating=float(request.review_rating) if request.review_rating is not None else None,
        review_comment=request.review_comment,
        advisor_reply=request.advisor_reply,
        payment=payment_summary,
    )


def _build_advisor_item(
    profile: ModeratorProfile,
    consultations: list[ConsultationRequest],
    current_user: User,
) -> AdvisorCatalogItem:
    advisor_user = profile.user
    active_mentees_count = sum(
        1 for item in consultations if item.status == ConsultationStatus.CONFIRMED
    )
    completed_plans_count = sum(
        1 for item in consultations if item.status == ConsultationStatus.COMPLETED
    )
    total_enrolled = active_mentees_count + completed_plans_count
    if total_enrolled > 0:
        completion_rate = round((completed_plans_count / total_enrolled) * 100)
    else:
        completion_rate = 100

    reviewed_requests = [
        item
        for item in consultations
        if item.review_rating is not None and item.review_comment is not None
    ]
    reviewed_requests.sort(
        key=lambda item: item.review_created_at or item.created_at,
        reverse=True,
    )

    reviews = [_serialize_review(item) for item in reviewed_requests]
    reviews_count = len(reviews)
    average_rating = (
        round(sum(review.rating for review in reviews) / reviews_count, 1)
        if reviews_count > 0
        else None
    )

    client_requests = [
        item
        for item in consultations
        if item.user_id == current_user.id
        and item.status in (ConsultationStatus.CONFIRMED, ConsultationStatus.COMPLETED)
    ]
    active_requests = [
        item for item in client_requests if item.status == ConsultationStatus.CONFIRMED
    ]
    is_client = len(client_requests) > 0
    is_active_client = len(active_requests) > 0
    active_enrollment_ends_at = active_requests[0].ends_at if active_requests else None
    has_reviewed = any(item.review_rating is not None for item in client_requests)

    can_view_contact = (
        is_client or current_user.id == profile.user_id or current_user.role == UserRole.ADMIN
    )
    advisor_contact = advisor_user.email if (can_view_contact and advisor_user) else None

    highlights = list(profile.plan_highlights) if profile.plan_highlights else []

    return AdvisorCatalogItem(
        user_id=profile.user_id,
        display_name=advisor_user.display_name if advisor_user else "Financial Advisor",
        headline=profile.headline,
        specialization=profile.specialization,
        experience_years=profile.experience_years,
        bio=profile.bio,
        education=profile.education,
        accreditation_details=profile.accreditation_details,
        methodology=profile.methodology,
        plan_title=profile.plan_title or "Personalized Saving Plan",
        plan_highlights=highlights,
        consultation_price=float(profile.consultation_price or Decimal("99.00")),
        currency="RON",
        plan_duration_value=profile.plan_duration_value or 30,
        plan_duration_unit=_normalize_duration_unit(profile.plan_duration_unit),
        consultation_duration_min=profile.consultation_duration_min,
        availability_notes=profile.availability_notes,
        verification_status=profile.verification_status,
        is_verified=profile.verification_status == VerificationStatus.APPROVED,
        is_listed=profile.is_listed,
        average_rating=average_rating,
        reviews_count=reviews_count,
        completion_rate=completion_rate,
        active_mentees_count=active_mentees_count,
        completed_plans_count=completed_plans_count,
        is_client=is_client,
        is_active_client=is_active_client,
        active_enrollment_ends_at=active_enrollment_ends_at,
        has_reviewed=has_reviewed,
        advisor_contact=advisor_contact,
        reviews=reviews,
    )


def get_student_enrollments(
    db: Session,
    current_user: User,
) -> StudentEnrollmentsResponse:
    """Return the user's currently active advisor plan (at most one) and enrollment history."""
    now = datetime.now(UTC)
    sync_expired_enrollments(db, user_id=current_user.id, now=now)

    rows = (
        db.scalars(
            select(ConsultationRequest)
            .options(
                joinedload(ConsultationRequest.moderator).joinedload(ModeratorProfile.user),
                joinedload(ConsultationRequest.payments),
            )
            .where(ConsultationRequest.user_id == current_user.id)
            .order_by(ConsultationRequest.created_at.desc(), ConsultationRequest.id.desc())
        )
        .unique()
        .all()
    )

    active_enrollment: StudentPlanEnrollmentItem | None = None
    history: list[StudentPlanEnrollmentItem] = []

    for row in rows:
        serialized = _serialize_enrollment(row, now=now)
        if serialized.is_active and active_enrollment is None:
            active_enrollment = serialized
        else:
            history.append(serialized)

    return StudentEnrollmentsResponse(
        active_enrollment=active_enrollment,
        history=history,
    )


def list_marketplace_advisors(
    db: Session,
    current_user: User,
    *,
    search: str | None = None,
) -> AdvisorMarketplaceResponse:
    """List verified, publicly listed advisors, reviews, and current user's enrollments."""
    now = datetime.now(UTC)
    sync_expired_enrollments(db, now=now)
    enrollments = get_student_enrollments(db, current_user)
    stmt = (
        select(ModeratorProfile)
        .join(User, User.id == ModeratorProfile.user_id)
        .options(joinedload(ModeratorProfile.user))
        .where(
            User.is_active.is_(True),
            ModeratorProfile.verification_status == VerificationStatus.APPROVED,
            ModeratorProfile.is_listed.is_(True),
            ModeratorProfile.consultation_price.is_not(None),
        )
    )

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                User.display_name.ilike(pattern),
                ModeratorProfile.headline.ilike(pattern),
                ModeratorProfile.specialization.ilike(pattern),
                ModeratorProfile.bio.ilike(pattern),
                ModeratorProfile.plan_title.ilike(pattern),
                ModeratorProfile.accreditation_details.ilike(pattern),
            )
        )

    profiles = db.scalars(stmt.order_by(ModeratorProfile.created_at.asc())).unique().all()
    advisor_ids = [profile.user_id for profile in profiles]

    consultations_by_advisor: dict[int, list[ConsultationRequest]] = {
        advisor_id: [] for advisor_id in advisor_ids
    }
    if advisor_ids:
        all_consultations = (
            db.scalars(
                select(ConsultationRequest)
                .options(
                    joinedload(ConsultationRequest.user),
                    joinedload(ConsultationRequest.moderator).joinedload(ModeratorProfile.user),
                )
                .where(ConsultationRequest.moderator_id.in_(advisor_ids))
            )
            .unique()
            .all()
        )
        for consultation in all_consultations:
            consultations_by_advisor.setdefault(consultation.moderator_id, []).append(consultation)

    advisor_items = [
        _build_advisor_item(
            profile,
            consultations_by_advisor.get(profile.user_id, []),
            current_user,
        )
        for profile in profiles
    ]

    recent_reviews_rows = (
        db.scalars(
            select(ConsultationRequest)
            .join(ModeratorProfile, ModeratorProfile.user_id == ConsultationRequest.moderator_id)
            .join(User, User.id == ModeratorProfile.user_id)
            .options(
                joinedload(ConsultationRequest.user),
                joinedload(ConsultationRequest.moderator).joinedload(ModeratorProfile.user),
            )
            .where(
                User.is_active.is_(True),
                ModeratorProfile.verification_status == VerificationStatus.APPROVED,
                ModeratorProfile.is_listed.is_(True),
                ConsultationRequest.review_rating.is_not(None),
                ConsultationRequest.review_comment.is_not(None),
            )
            .order_by(
                ConsultationRequest.review_created_at.desc(),
                ConsultationRequest.id.desc(),
            )
            .limit(6)
        )
        .unique()
        .all()
    )

    recent_reviews = [_serialize_review(row) for row in recent_reviews_rows]
    return AdvisorMarketplaceResponse(
        advisors=advisor_items,
        recent_reviews=recent_reviews,
        active_enrollment=enrollments.active_enrollment,
        enrollment_history=enrollments.history,
    )


def get_moderator_dashboard(
    db: Session,
    current_user: User,
) -> ModeratorAdvisorDashboardResponse:
    """Return the authenticated moderator's advisor profile, plan summary, and feedback."""
    sync_expired_enrollments(db, moderator_id=current_user.id)
    profile = db.scalar(
        select(ModeratorProfile)
        .options(joinedload(ModeratorProfile.user))
        .where(ModeratorProfile.user_id == current_user.id)
    )
    if profile is None:
        placeholder = AdvisorCatalogItem(
            user_id=current_user.id,
            display_name=current_user.display_name,
            headline="Certified Financial Advisor",
            specialization="Student Budgeting & Cost Cutting",
            experience_years=1,
            bio="",
            education=None,
            accreditation_details="",
            methodology=None,
            plan_title="3-Month Student Starter Plan",
            plan_highlights=list(DEFAULT_PLAN_HIGHLIGHTS),
            consultation_price=99.0,
            currency="RON",
            plan_duration_value=30,
            plan_duration_unit="days",
            consultation_duration_min=45,
            availability_notes=None,
            verification_status=VerificationStatus.PENDING,
            is_verified=False,
            is_listed=False,
            average_rating=None,
            reviews_count=0,
            completion_rate=100,
            active_mentees_count=0,
            completed_plans_count=0,
            is_client=False,
            is_active_client=False,
            active_enrollment_ends_at=None,
            has_reviewed=False,
            advisor_contact=current_user.email,
            reviews=[],
        )
        return ModeratorAdvisorDashboardResponse(has_profile=False, profile=placeholder)

    consultations = (
        db.scalars(
            select(ConsultationRequest)
            .options(
                joinedload(ConsultationRequest.user),
                joinedload(ConsultationRequest.moderator).joinedload(ModeratorProfile.user),
            )
            .where(ConsultationRequest.moderator_id == current_user.id)
        )
        .unique()
        .all()
    )
    return ModeratorAdvisorDashboardResponse(
        has_profile=True,
        profile=_build_advisor_item(profile, consultations, current_user),
    )


def upsert_moderator_profile(
    db: Session,
    current_user: User,
    payload: AdvisorProfileUpdateRequest,
) -> ModeratorAdvisorDashboardResponse:
    """Create or update the authenticated moderator's public advisor profile and saving plan."""
    profile = db.scalar(
        select(ModeratorProfile)
        .options(joinedload(ModeratorProfile.user))
        .where(ModeratorProfile.user_id == current_user.id)
    )

    highlights = payload.plan_highlights or list(DEFAULT_PLAN_HIGHLIGHTS)
    resolved_duration_value = (
        payload.plan_duration_value
        if payload.plan_duration_value is not None
        else (profile.plan_duration_value if profile is not None else 30)
    )
    resolved_duration_unit = _normalize_duration_unit(
        payload.plan_duration_unit
        if payload.plan_duration_unit is not None
        else (profile.plan_duration_unit if profile is not None else "days")
    )
    if resolved_duration_unit == "months" and resolved_duration_value > 60:
        raise ValueError("Month-based plan duration cannot exceed 60 months.")

    if profile is None:
        accreditation_text = payload.accreditation_details or payload.bio
        profile = ModeratorProfile(
            user_id=current_user.id,
            bio=payload.bio,
            headline=payload.headline or "Certified Financial Planner & Budgeting Coach",
            specialization=payload.specialization or "Student Budgeting & Cost Cutting",
            experience_years=(
                payload.experience_years if payload.experience_years is not None else 1
            ),
            education=payload.education,
            accreditation_details=accreditation_text,
            methodology=payload.methodology,
            plan_title=payload.plan_title,
            plan_highlights=highlights,
            consultation_price=payload.consultation_price,
            plan_duration_value=resolved_duration_value,
            plan_duration_unit=resolved_duration_unit,
            consultation_duration_min=45,
            is_listed=payload.is_listed,
            verification_status=VerificationStatus.PENDING,
        )
        db.add(profile)
    else:
        profile.bio = payload.bio
        profile.plan_title = payload.plan_title
        profile.consultation_price = payload.consultation_price
        profile.plan_duration_value = resolved_duration_value
        profile.plan_duration_unit = resolved_duration_unit
        profile.plan_highlights = highlights
        profile.is_listed = payload.is_listed
        if payload.headline is not None:
            profile.headline = payload.headline
        if payload.specialization is not None:
            profile.specialization = payload.specialization
        if payload.experience_years is not None:
            profile.experience_years = payload.experience_years
        if payload.education is not None:
            profile.education = payload.education
        if payload.accreditation_details is not None:
            profile.accreditation_details = payload.accreditation_details
        if payload.methodology is not None:
            profile.methodology = payload.methodology

    db.commit()
    return get_moderator_dashboard(db, current_user)


def purchase_saving_plan_mock(
    db: Session,
    current_user: User,
    advisor_id: int,
    payload: MockPlanPurchaseRequest,
) -> MockPlanPurchaseResponse:
    """Mock checkout for purchasing an advisor's saving plan without real Stripe billing."""
    if advisor_id == current_user.id:
        raise AdvisorConflictError("You cannot purchase your own saving plan.")

    profile = db.scalar(
        select(ModeratorProfile)
        .join(User, User.id == ModeratorProfile.user_id)
        .options(joinedload(ModeratorProfile.user))
        .where(
            ModeratorProfile.user_id == advisor_id,
            User.is_active.is_(True),
            ModeratorProfile.verification_status == VerificationStatus.APPROVED,
            ModeratorProfile.is_listed.is_(True),
            ModeratorProfile.consultation_price.is_not(None),
        )
    )
    if profile is None or profile.consultation_price is None:
        raise AdvisorNotFoundError("Advisor or saving plan not found.")

    now = datetime.now(UTC)
    sync_expired_enrollments(db, user_id=current_user.id, now=now)

    existing_active = db.scalar(
        select(ConsultationRequest).where(
            ConsultationRequest.user_id == current_user.id,
            ConsultationRequest.status == ConsultationStatus.CONFIRMED,
        )
    )
    if existing_active is not None:
        raise AdvisorConflictError(
            "You already have an active saving plan. You can enroll in a new plan once your "
            "current period expires."
        )

    duration_value = profile.plan_duration_value or 30
    duration_unit = _normalize_duration_unit(profile.plan_duration_unit)
    starts_at = now
    ends_at = _add_plan_duration(starts_at, duration_value, duration_unit)

    advisor_email = profile.user.email if profile.user else "advisor@balanceup.app"
    consultation = ConsultationRequest(
        user_id=current_user.id,
        moderator_id=advisor_id,
        message=payload.message or f"Purchased saving plan: {profile.plan_title}",
        status=ConsultationStatus.CONFIRMED,
        user_contact=current_user.email,
        moderator_contact=advisor_email,
        responded_at=now,
        plan_title_snapshot=profile.plan_title,
        plan_highlights_snapshot=list(profile.plan_highlights) if profile.plan_highlights else [],
        plan_price_snapshot=profile.consultation_price,
        plan_currency_snapshot="RON",
        plan_duration_value_snapshot=duration_value,
        plan_duration_unit_snapshot=duration_unit,
        starts_at=starts_at,
        ends_at=ends_at,
    )
    db.add(consultation)
    db.flush()

    payment = Payment(
        consultation_request_id=consultation.id,
        provider="mock_stripe",
        provider_payment_id=f"mock_cs_{uuid4().hex[:20]}",
        amount=profile.consultation_price,
        currency="RON",
        status=PaymentStatus.SUCCEEDED,
        paid_at=now,
    )
    db.add(payment)
    db.commit()
    db.refresh(consultation)
    db.refresh(payment)

    return MockPlanPurchaseResponse(
        consultation_id=consultation.id,
        payment_id=payment.id,
        advisor_id=advisor_id,
        plan_title=profile.plan_title,
        amount=float(payment.amount),
        currency=payment.currency.strip(),
        duration_value=duration_value,
        duration_unit=duration_unit,
        starts_at=starts_at,
        ends_at=ends_at,
        provider=payment.provider,
        payment_status=payment.status,
        consultation_status=consultation.status,
        advisor_contact=advisor_email,
        message=(
            "Mock payment confirmed! Your saving plan is now active, advisor contact details "
            "are unlocked, and you can submit a review."
        ),
    )


def submit_advisor_review(
    db: Session,
    current_user: User,
    advisor_id: int,
    payload: AdvisorReviewCreateRequest,
) -> AdvisorReviewItem:
    """Allow a verified client who purchased the advisor's plan to submit or update a review."""
    consultation = db.scalar(
        select(ConsultationRequest)
        .options(
            joinedload(ConsultationRequest.user),
            joinedload(ConsultationRequest.moderator).joinedload(ModeratorProfile.user),
        )
        .where(
            ConsultationRequest.user_id == current_user.id,
            ConsultationRequest.moderator_id == advisor_id,
            ConsultationRequest.status.in_(
                (ConsultationStatus.CONFIRMED, ConsultationStatus.COMPLETED)
            ),
        )
        .order_by(ConsultationRequest.created_at.desc(), ConsultationRequest.id.desc())
    )
    if consultation is None:
        raise AdvisorForbiddenError(
            "Only students who purchased this saving plan can leave a review."
        )

    consultation.review_rating = payload.rating.quantize(Decimal("0.1"))
    consultation.review_comment = payload.comment
    consultation.review_created_at = datetime.now(UTC)

    db.commit()
    db.refresh(consultation)
    return _serialize_review(consultation)


def reply_to_advisor_review(
    db: Session,
    current_user: User,
    consultation_id: int,
    payload: AdvisorReviewReplyRequest,
) -> AdvisorReviewItem:
    """Allow an advisor to reply to a student review on their saving plan."""
    consultation = db.scalar(
        select(ConsultationRequest)
        .options(
            joinedload(ConsultationRequest.user),
            joinedload(ConsultationRequest.moderator).joinedload(ModeratorProfile.user),
        )
        .where(ConsultationRequest.id == consultation_id)
    )
    if consultation is None or consultation.review_rating is None:
        raise AdvisorNotFoundError("Student review not found.")

    if consultation.moderator_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise AdvisorForbiddenError("You can only reply to reviews on your own saving plan.")

    consultation.advisor_reply = payload.reply
    consultation.advisor_replied_at = datetime.now(UTC)

    db.commit()
    db.refresh(consultation)
    return _serialize_review(consultation)
