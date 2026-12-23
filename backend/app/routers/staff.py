from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Query, Request, UploadFile
from pydantic import StringConstraints
from sqlalchemy import select

from .. import audit, workflow
from ..images import delete_images
from ..models import (
    CLOSED, Category, Complaint, Department, ImageKind, Role, Severity, Status, User, utcnow,
)
from ..schemas import (
    AssignIn, ComplaintList, ComplaintOut, NoteIn, ReporterOut, ReviewIn, Sort, StatusFilter,
    StatusIn,
)
from ..security import DB, Admin, ClientIP, Staff
from .common import (
    expect_status, filtered, find, page_of, render, render_one, staff_scope, store_image,
)

router = APIRouter(prefix="/admin/complaints", tags=["staff: complaints"])

OPEN = tuple(s for s in Status if s not in CLOSED)
# New status: (allowed current statuses, admin only, timeline label)
STEPS = {
    "under_review": ((Status.submitted,), True, "Under municipal review"),
    "in_progress": ((Status.assigned,), False, "Work in progress"),
    "rejected": (
        (Status.submitted, Status.under_review, Status.assigned), True, "Complaint rejected",
    ),
}


@router.get("", response_model=ComplaintList)
def list_complaints(
    user: Staff,
    db: DB,
    request: Request,
    status: StatusFilter | None = None,
    category: Category | None = None,
    severity: Severity | None = None,
    department_id: str | None = None,
    unassigned: bool = False,
    open_only: bool = False,
    search: Annotated[str | None, Query(max_length=100)] = None,
    sort: Sort = "priority_desc",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
):
    """Admins see all complaints, officials only their department's."""
    query = filtered(
        select(Complaint).where(staff_scope(user)), status, category, severity, search
    )
    if department_id:
        query = query.where(Complaint.department_id == department_id)
    if unassigned:
        query = query.where(Complaint.department_id.is_(None))
    if open_only or unassigned:
        query = query.where(Complaint.status.not_in(CLOSED))
    total, rows = page_of(db, query, sort, page, page_size)
    return {"items": render(db, request, "staff", rows), "total": total}


@router.get("/{complaint_id}", response_model=ComplaintOut)
def read_complaint(complaint_id: str, user: Staff, db: DB, request: Request):
    return render_one(db, request, "staff", find(db, complaint_id, staff_scope(user)))


@router.get("/{complaint_id}/reporter", response_model=ReporterOut)
def reveal_reporter(complaint_id: str, user: Admin, db: DB, ip: ClientIP):
    """Reporter identity is left out of every other staff response; each look is audited."""
    complaint = find(db, complaint_id)
    audit.record(db, "complaint.reporter_viewed", complaint.reference_code, user, ip)
    db.commit()
    return db.get(User, complaint.reporter_id)


@router.patch("/{complaint_id}", response_model=ComplaintOut)
def correct(
    complaint_id: str, body: ReviewIn, user: Admin, db: DB, ip: ClientIP, request: Request
):
    """Correct the analysed category, severity or priority."""
    complaint = find(db, complaint_id, lock=True)
    expect_status(complaint, *OPEN)
    changes = {}
    for field, new in body.model_dump(exclude_none=True).items():
        old = getattr(complaint, field)
        if old != new:
            changes[field] = [getattr(old, "value", old), getattr(new, "value", new)]
            setattr(complaint, field, new)
    if changes:
        # An already escalated complaint keeps its missed deadline on record.
        if "severity" in changes and complaint.escalation_level == 0:
            workflow.set_deadline(complaint, complaint.created_at)
        if "category" in changes:
            complaint.auto_category = False
        audit.record(db, "complaint.corrected", complaint.reference_code, user, ip, **changes)
        db.commit()
    return render_one(db, request, "staff", complaint)


@router.patch("/{complaint_id}/assign", response_model=ComplaintOut)
def assign(complaint_id: str, body: AssignIn, user: Admin, db: DB, ip: ClientIP, request: Request):
    complaint = find(db, complaint_id, lock=True)
    expect_status(complaint, *OPEN)
    department = db.get(Department, body.department_id)
    if not department:
        raise HTTPException(400, "Unknown department.")
    if complaint.department_id == department.id:
        raise HTTPException(409, "Already assigned to this department.")
    previous = complaint.department_id
    complaint.department_id = department.id
    complaint.status = Status.assigned
    workflow.add_event(
        db, complaint, "ASSIGNED", f"Assigned to {department.name}", user, body.note
    )
    audit.record(
        db, "complaint.assigned", complaint.reference_code, user, ip,
        department=[previous, department.id],
    )
    db.commit()
    return render_one(db, request, "staff", complaint)


@router.patch("/{complaint_id}/status", response_model=ComplaintOut)
def set_status(
    complaint_id: str, body: StatusIn, user: Staff, db: DB, ip: ClientIP, request: Request
):
    """Start review, start work, or reject. Rejecting needs a note, which the citizen sees."""
    allowed, admin_only, label = STEPS[body.status]
    complaint = find(db, complaint_id, staff_scope(user), lock=True)
    if admin_only and user.role != Role.admin:
        raise HTTPException(403, "You do not have permission to do this.")
    if body.status == "rejected" and not body.note:
        raise HTTPException(400, "Give a reason for rejecting this complaint.")
    expect_status(complaint, *allowed)
    previous = complaint.status
    complaint.status = Status(body.status)
    if body.status == "rejected":
        complaint.next_escalation_at = None
    workflow.add_event(db, complaint, body.status.upper(), label, user, body.note)
    audit.record(
        db, "complaint.status_changed", complaint.reference_code, user, ip,
        status=[previous.value, body.status],
    )
    db.commit()
    return render_one(db, request, "staff", complaint)


@router.post("/{complaint_id}/resolution-proof", response_model=ComplaintOut)
def resolve(
    complaint_id: str,
    user: Staff,
    db: DB,
    ip: ClientIP,
    request: Request,
    before: Annotated[UploadFile, File()],
    after: Annotated[UploadFile, File()],
    note: Annotated[str, StringConstraints(strip_whitespace=True), Form(max_length=500)] = "",
):
    """Marks the complaint resolved. Both photos are required."""
    complaint = find(db, complaint_id, staff_scope(user), lock=True)
    expect_status(complaint, Status.in_progress)
    saved = []
    try:
        for kind, upload in ((ImageKind.before, before), (ImageKind.after, after)):
            image = store_image(upload, user, kind)
            saved.append(image)
            image.complaint_id = complaint.id
            db.add(image)
        complaint.status = Status.resolved
        complaint.resolved_at = utcnow()
        complaint.resolution_note = note
        complaint.next_escalation_at = None
        workflow.add_event(db, complaint, "RESOLVED", "Issue resolved", user, note)
        audit.record(db, "complaint.resolved", complaint.reference_code, user, ip)
        db.commit()
    except Exception:
        delete_images([image.filename for image in saved])
        raise
    return render_one(db, request, "staff", complaint)


@router.post("/{complaint_id}/reopen", response_model=ComplaintOut)
def reopen(complaint_id: str, body: NoteIn, user: Admin, db: DB, ip: ClientIP, request: Request):
    """Reopening a resolved or rejected complaint starts a new deadline."""
    complaint = find(db, complaint_id, lock=True)
    expect_status(complaint, *CLOSED)
    complaint.status = Status.assigned if complaint.department_id else Status.under_review
    complaint.resolved_at = None
    complaint.resolution_note = ""
    workflow.set_deadline(complaint, utcnow())
    workflow.add_event(db, complaint, "REOPENED", "Complaint reopened", user, body.note)
    audit.record(db, "complaint.reopened", complaint.reference_code, user, ip)
    db.commit()
    return render_one(db, request, "staff", complaint)
