"""Measurements for the team and for research: how good the automatic answers are, and how
quickly complaints are handled. Nothing here identifies a citizen or a place."""
import csv
import io
import math
from collections import Counter, defaultdict
from statistics import median

from fastapi import APIRouter, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import audit
from ..models import Complaint, ComplaintImage, ImageKind, Status, StatusEvent
from ..schemas import InsightsOut
from ..security import DB, Admin, ClientIP

router = APIRouter(prefix="/admin", tags=["admin: insights"])

# In these states staff have dealt with the complaint, so what they left unchanged counts as
# agreement. A rejected complaint says nothing about whether its category was right.
CHECKED = (Status.assigned, Status.in_progress, Status.resolved)


def hours(begin, end) -> float | None:
    return round((end - begin).total_seconds() / 3600, 2) if begin and end else None


def first_events(db: Session, action: str) -> dict:
    return dict(db.execute(
        select(StatusEvent.complaint_id, func.min(StatusEvent.created_at))
        .where(StatusEvent.action == action)
        .group_by(StatusEvent.complaint_id)
    ).all())


def on_time(complaint: Complaint) -> bool | None:
    return complaint.resolved_at <= complaint.due_at if complaint.resolved_at else None


@router.get("/insights", response_model=InsightsOut)
def insights(user: Admin, db: DB):
    complaints = db.scalars(select(Complaint)).all()
    assigned = first_events(db, "ASSIGNED")
    escalated = first_events(db, "ESCALATED")

    category, severity = defaultdict(Counter), defaultdict(Counter)
    changes = Counter()
    for c in complaints:
        if c.status not in CHECKED:
            continue
        version = c.ai["model_version"]
        severity[version][c.ai["severity"] == c.severity.value] += 1
        # Only when the citizen left the choice to the AI. Older rows do not say, so skip them.
        if c.ai.get("auto"):
            suggested = c.ai["used_category"]  # "other" when the AI was too unsure
            category[version][suggested == c.category.value] += 1
            if suggested != c.category.value:
                changes[suggested, c.category.value] += 1

    def agreement(counts: Counter) -> dict:
        return {"checked": counts.total(), "kept": counts[True]}

    to_assign = [hours(c.created_at, assigned[c.id]) for c in complaints if c.id in assigned]
    to_resolve = sorted(hours(c.created_at, c.resolved_at) for c in complaints if c.resolved_at)
    return {
        "models": [
            {
                "model_version": version,
                "category": agreement(category[version]),
                "severity": agreement(severity[version]),
            }
            for version in sorted(severity)
        ],
        "category_changes": [
            {"suggested": a, "corrected": b, "count": n} for (a, b), n in changes.most_common()
        ],
        "resolved": len(to_resolve),
        "resolved_on_time": sum(bool(on_time(c)) for c in complaints),
        "median_hours_to_assign": round(median(to_assign), 1) if to_assign else None,
        "median_hours_to_resolve": round(median(to_resolve), 1) if to_resolve else None,
        "hours_to_resolve_90th": (
            round(to_resolve[math.ceil(0.9 * len(to_resolve)) - 1], 1) if to_resolve else None
        ),
        "escalated_ever": len(escalated),
        "total": len(complaints),
    }


@router.get("/export.csv")
def export(user: Admin, db: DB, ip: ClientIP) -> Response:
    """One row per complaint, without names, contact details, text, photos, address, position,
    tracking number or exact time."""
    assigned = first_events(db, "ASSIGNED")
    escalations = dict(db.execute(
        select(StatusEvent.complaint_id, func.count())
        .where(StatusEvent.action == "ESCALATED").group_by(StatusEvent.complaint_id)
    ).all())
    photos = dict(db.execute(
        select(ComplaintImage.complaint_id, func.count())
        .where(ComplaintImage.kind == ImageKind.report).group_by(ComplaintImage.complaint_id)
    ).all())
    complaints = db.scalars(select(Complaint).order_by(Complaint.id)).all()
    columns = [
        "row", "reported_on", "status", "department", "category_chosen_by", "ai_category",
        "ai_confidence", "final_category", "ai_severity", "final_severity", "ai_priority",
        "final_priority", "model_version", "photos", "description_words", "hours_to_assign",
        "hours_to_resolve", "resolved_on_time", "escalations",
    ]
    text = io.StringIO()
    writer = csv.writer(text)
    writer.writerow(columns)
    chosen_by = {True: "ai", False: "citizen", None: "unknown"}
    for number, c in enumerate(complaints, 1):
        writer.writerow([
            number, c.created_at.date().isoformat(), c.status.value, c.department_id,
            chosen_by[c.ai.get("auto")], c.ai["detected_category"], c.ai["category_confidence"],
            c.category.value, c.ai["severity"], c.severity.value, c.ai["priority_score"],
            c.priority_score, c.ai["model_version"], photos.get(c.id, 0),
            len(c.description.split()), hours(c.created_at, assigned.get(c.id)),
            hours(c.created_at, c.resolved_at), on_time(c), escalations.get(c.id, 0),
        ])
    audit.record(db, "research.exported", "complaints", user, ip, rows=len(complaints))
    db.commit()
    return Response(
        text.getvalue(), media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="civicfix-data.csv"'},
    )
