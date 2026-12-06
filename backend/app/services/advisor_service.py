from datetime import UTC, datetime
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.consultation import ConsultationRequest, Payment
from app.models.enums import ConsultationStatus, PaymentStatus, UserRole, VerificationStatus
from app.models.user import ModeratorProfile, User
from app.schemas.advisor import (
    AdvisorCatalogItem,
    AdvisorMarketplaceResponse,
    AdvisorProfileUpdateRequest,
    AdvisorReviewCreateRequest,
    AdvisorReviewItem,
    AdvisorReviewReplyRequest,
    MockPlanPurchaseRequest,
    MockPlanPurchaseResponse,
    ModeratorAdvisorDashboardResponse,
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


def _serialize_review(request: ConsultationRequest) -> AdvisorReviewItem:
    advisor_user = request.moderator.user if request.moderator else None
    advisor_name = advisor_user.display_name if advisor_user else "Financial Advisor"
    plan_title = (
        request.moderator.plan_title
        if request.moderator and request.moderator.plan_title
        else "Personalized Saving Plan"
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
    is_client = len(client_requests) > 0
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
        has_reviewed=has_reviewed,
        advisor_contact=advisor_contact,
        reviews=reviews,
    )


def list_marketplace_advisors(
    db: Session,
    current_user: User,
    *,
    search: str | None = None,
) -> AdvisorMarketplaceResponse:
    """List verified, publicly listed advisors with saving plans and recent student reviews."""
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
    )


def get_moderator_dashboard(
    db: Session,
    current_user: User,
) -> ModeratorAdvisorDashboardResponse:
    """Return the authenticated moderator's advisor profile, plan summary, and feedback."""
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
            consultation_duration_min=45,
            is_listed=payload.is_listed,
            verification_status=VerificationStatus.PENDING,
        )
        db.add(profile)
    else:
        profile.bio = payload.bio
        profile.plan_title = payload.plan_title
        profile.consultation_price = payload.consultation_price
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

    existing_active = db.scalar(
        select(ConsultationRequest).where(
            ConsultationRequest.user_id == current_user.id,
            ConsultationRequest.moderator_id == advisor_id,
            ConsultationRequest.status.in_(
                (ConsultationStatus.CONFIRMED, ConsultationStatus.COMPLETED)
            ),
        )
    )
    if existing_active is not None:
        raise AdvisorConflictError(
            "You have already purchased this advisor's saving plan and can leave a review."
        )

    now = datetime.now(UTC)
    advisor_email = profile.user.email if profile.user else "advisor@balanceup.app"
    consultation = ConsultationRequest(
        user_id=current_user.id,
        moderator_id=advisor_id,
        message=payload.message or f"Purchased saving plan: {profile.plan_title}",
        status=ConsultationStatus.CONFIRMED,
        user_contact=current_user.email,
        moderator_contact=advisor_email,
        responded_at=now,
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
