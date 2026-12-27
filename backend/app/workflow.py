"""Rules for moving a complaint through its life, shared by the API and background job."""
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import ai, audit
from .config import settings
from .images import delete_images, image_path
from .models import (
    CLOSED, Category, CategoryRoute, Complaint, ComplaintImage, ImageKind, Role, Severity,
    StatusEvent, User, utcnow,
)

MAX_ESCALATION = 2
ACTOR_LABELS = {
    Role.citizen: "Citizen",
    Role.official: "Department Official",
    Role.admin: "Municipal Admin",
}


def sla_hours(severity: Severity) -> int:
    return getattr(settings, f"sla_hours_{severity.value}")


def set_deadline(complaint: Complaint, start) -> None:
    complaint.due_at = start + timedelta(hours=sla_hours(complaint.severity))
    complaint.next_escalation_at = complaint.due_at
    complaint.escalation_level = 0


def add_event(
    db: Session,
    complaint: Complaint,
    action: str,
    label: str,
    actor: User | None = None,
    detail: str | None = None,
    actor_label: str = "CivicFix System",
) -> None:
    db.add(
        StatusEvent(
            complaint_id=complaint.id,
            action=action,
            label=label,
            detail=detail or "",
            actor_role=actor.role.value if actor else "system",
            actor_label=ACTOR_LABELS[actor.role] if actor else actor_label,
        )
    )
    complaint.updated_at = utcnow()


def department_for(db: Session, category: Category) -> str | None:
    return db.scalar(select(CategoryRoute.department_id).where(CategoryRoute.category == category))


def analyze(complaint: Complaint, images: list[ComplaintImage]) -> ai.Analysis:
    """Run the analysis and store its results on the complaint, including the deadline."""
    result = ai.analyze(
        complaint.title,
        complaint.description,
        None if complaint.auto_category else complaint.category,
        [image_path(i.filename) for i in images if i.kind == ImageKind.report],
    )
    if complaint.auto_category:
        confidence = result.category_confidence
        confident = confidence is None or confidence >= settings.ai_min_confidence
        complaint.category = result.detected_category if confident else Category.other
    complaint.severity = result.severity
    complaint.priority_score = result.priority_score
    # Kept for the insights page: who chose the category, and which one was used at first.
    complaint.ai = result.model_dump(mode="json") | {
        "auto": complaint.auto_category, "used_category": complaint.category.value,
    }
    set_deadline(complaint, complaint.created_at)
    return result


def escalate_overdue(db: Session) -> int:
    """Raise the escalation level of open complaints past their deadline."""
    now = utcnow()
    overdue = db.scalars(
        select(Complaint)
        .where(Complaint.next_escalation_at <= now, Complaint.status.not_in(CLOSED))
        .order_by(Complaint.id)
        .with_for_update(skip_locked=True)
    ).all()
    for complaint in overdue:
        while complaint.next_escalation_at and complaint.next_escalation_at <= now:
            complaint.escalation_level += 1
            complaint.next_escalation_at = (
                complaint.next_escalation_at + timedelta(hours=settings.escalation_step_hours)
                if complaint.escalation_level < MAX_ESCALATION
                else None
            )
        level = complaint.escalation_level
        add_event(
            db, complaint, "ESCALATED", f"Escalated to level {level}",
            detail="The resolution deadline has passed.",
        )
        audit.record(db, "complaint.escalated", complaint.reference_code, level=level)
    db.commit()
    return len(overdue)


def delete_abandoned_uploads(db: Session) -> int:
    """Remove photos uploaded more than a day ago that no complaint uses."""
    images = db.scalars(
        select(ComplaintImage)
        .where(
            ComplaintImage.complaint_id.is_(None),
            ComplaintImage.created_at < utcnow() - timedelta(days=1),
        )
        .with_for_update(skip_locked=True)
    ).all()
    for image in images:
        db.delete(image)
    db.commit()
    delete_images([image.filename for image in images])
    return len(images)
