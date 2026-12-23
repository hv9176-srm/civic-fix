"""Turns database rows into responses. What each kind of viewer may see is decided here."""
from typing import Literal

from .config import settings
from .images import signed_url
from .models import Category, Complaint, ImageKind, Status, User

Viewer = Literal["owner", "staff", "public"]

CATEGORY_LABELS = {
    Category.pothole: "Pothole",
    Category.garbage: "Garbage accumulation",
    Category.damaged_road: "Damaged road",
    Category.streetlight: "Broken streetlight",
    Category.drainage: "Drainage problem",
    Category.other: "Infrastructure issue",
}
HIDDEN = "Hidden to protect the person who reported this."


def user_view(user: User) -> dict:
    return {
        "id": f"usr_{user.id}",
        "full_name": user.full_name,
        "email": user.email,
        "phone": user.phone,
        "role": user.role,
        "default_anonymous": user.default_anonymous,
        "email_notifications": user.email_notifications,
        "department": user.department,
        "created_at": user.created_at,
    }


def area_label(address: str) -> str:
    parts = [part.strip() for part in address.split(",") if part.strip()]
    return ", ".join(parts[:2])


def _reporter(c: Complaint, viewer: Viewer) -> str:
    # Staff always see "Anonymous" here; the audited reporter endpoint has the identity.
    return "Anonymous Citizen" if c.is_anonymous or viewer == "staff" else c.reporter.full_name


def _title(c: Complaint, private: bool) -> str:
    return f"{CATEGORY_LABELS[c.category]} reported" if private else c.title


def _latest(c: Complaint, kind: ImageKind):
    return next((i for i in reversed(c.images) if i.kind == kind), None)


def _proof(c: Complaint, base_url: str) -> dict | None:
    before, after = _latest(c, ImageKind.before), _latest(c, ImageKind.after)
    if c.status != Status.resolved or not before or not after:
        return None
    return {
        "before_image_url": signed_url(base_url, before.filename),
        "after_image_url": signed_url(base_url, after.filename),
        "note": c.resolution_note or "Marked as resolved by the department.",
        "resolved_by_department": c.department.name if c.department else "Municipal Admin",
        "resolved_at": c.resolved_at,
    }


def complaint_view(
    c: Complaint, viewer: Viewer, base_url: str, routes: dict[Category, str]
) -> dict:
    public = viewer == "public"
    private = public and not settings.public_details
    # A person's correction replaces the analysis, so the parts it no longer explains go too.
    corrected_score = c.priority_score != c.ai["priority_score"]
    corrected_severity = c.severity.value != c.ai["severity"]
    analysis = {
        **c.ai,
        "severity": c.severity,
        "severity_reason": (
            "" if private
            else "Set by a municipal admin." if corrected_severity
            else c.ai["severity_reason"]
        ),
        "priority_score": c.priority_score,
        "priority_breakdown": None if corrected_score else c.ai["priority_breakdown"],
        "recommended_department_id": routes.get(c.category),
        "summary": HIDDEN if private else c.ai["summary"],
    }
    return {
        "id": c.public_id,
        "reference_code": c.reference_code,
        "title": _title(c, private),
        "description": HIDDEN if private else c.description,
        "category": c.category,
        "status": c.status,
        "is_anonymous": c.is_anonymous,
        "is_owner": viewer == "owner",
        "reporter_display": _reporter(c, viewer),
        "location": {
            # Three decimals is about 100 m.
            "latitude": round(c.latitude, 3) if public else c.latitude,
            "longitude": round(c.longitude, 3) if public else c.longitude,
            "address": (
                "Approximate location" if private
                else area_label(c.address) if public
                else c.address
            ),
            "landmark": None if public else c.landmark,
            "area_label": "Approximate location" if private else area_label(c.address),
        },
        "images": [] if private else [
            {
                "id": i.id,
                "url": signed_url(base_url, i.filename),
                "filename": f"photo-{n}.jpg" if public else i.original_name,
                "uploaded_at": i.created_at,
            }
            for n, i in enumerate((i for i in c.images if i.kind == ImageKind.report), 1)
        ],
        "ai_analysis": analysis,
        "department": c.department,
        "sla_deadline": c.due_at,
        "is_escalated": c.escalated,
        "escalation_level": c.escalation_level if c.escalated else 0,
        "escalation_reason": (
            "This complaint was not resolved before its deadline." if c.escalated else None
        ),
        "resolution_proof": None if private else _proof(c, base_url),
        "timeline": [
            {
                "id": f"evt_{e.id}",
                "action": e.action,
                "label": e.label,
                "detail": "" if public else e.detail,
                "actor_role": e.actor_role,
                "actor_label": e.actor_label,
                "timestamp": e.created_at,
            }
            for e in c.events
            if not (public and e.actor_role == "citizen" and e.action != "COMPLAINT_SUBMITTED")
        ],
        "created_at": c.created_at,
        "updated_at": c.updated_at,
    }


def map_view(c: Complaint, viewer: Viewer, base_url: str) -> dict:
    public = viewer == "public"
    private = public and not settings.public_details
    photo = next((i for i in c.images if i.kind == ImageKind.report), None)
    return {
        "id": c.public_id,
        "reference_code": c.reference_code,
        "title": _title(c, private),
        "category": c.category,
        "status": c.status,
        "severity": c.severity,
        "priority_score": c.priority_score,
        "is_escalated": c.escalated,
        "latitude": round(c.latitude, 3) if public else c.latitude,
        "longitude": round(c.longitude, 3) if public else c.longitude,
        "area_label": "Approximate location" if private else area_label(c.address),
        "reporter_display": _reporter(c, viewer),
        "summary": "" if private else c.ai["summary"],
        "thumbnail_url": signed_url(base_url, photo.filename) if photo and not private else None,
        "department_name": c.department.name if c.department else None,
        "sla_deadline": c.due_at,
        "created_at": c.created_at,
        "has_resolution_proof": c.status == Status.resolved
        and _latest(c, ImageKind.after) is not None,
    }
