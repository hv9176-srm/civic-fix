"""Helpers shared by the citizen and staff complaint endpoints."""
import re

from fastapi import HTTPException, Request, UploadFile
from sqlalchemy import Select, func, or_, select, true
from sqlalchemy.orm import Session, selectinload

from ..db import begin_change
from ..images import image_path, save_image
from ..models import (
    CLOSED, Category, CategoryRoute, Complaint, ComplaintImage, ImageKind, Role, Severity, Status,
    User,
)
from ..views import Viewer, complaint_view

SORTS = {
    "newest": (Complaint.id.desc(),),
    "priority_desc": (Complaint.priority_score.desc(), Complaint.id),
    "sla_asc": (Complaint.due_at, Complaint.id),
}


def staff_scope(user: User):
    """The complaints a staff member may see. Every staff query must use this."""
    return true() if user.role == Role.admin else Complaint.department_id == user.department_id


def find(db: Session, public_id: str, *conditions, lock: bool = False) -> Complaint:
    if lock:
        begin_change(db)
    query = select(Complaint).where(Complaint.public_id == public_id, *conditions)
    complaint = db.scalar(query.with_for_update() if lock else query)
    if not complaint:
        # Same answer for "missing" and "not yours", so IDs cannot be probed.
        raise HTTPException(404, "Complaint not found.")
    return complaint


def expect_status(complaint: Complaint, *allowed: Status) -> None:
    if complaint.status not in allowed:
        current = complaint.status.value.replace("_", " ")
        raise HTTPException(409, f"This is not possible while the complaint is {current}.")


def filtered(
    query: Select,
    status: str | None,
    category: Category | None,
    severity: Severity | None,
    search: str | None = None,
) -> Select:
    if status == "escalated":
        query = query.where(Complaint.escalation_level > 0, Complaint.status.not_in(CLOSED))
    elif status:
        query = query.where(Complaint.status == Status(status))
    if category:
        query = query.where(Complaint.category == category)
    if severity:
        query = query.where(Complaint.severity == severity)
    if search and search.strip():
        columns = (Complaint.reference_code, Complaint.title, Complaint.address)
        query = query.where(or_(*(c.icontains(search.strip(), autoescape=True) for c in columns)))
    return query


def page_of(db: Session, query: Select, sort: str, page: int, page_size: int):
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(
        query.options(
            selectinload(Complaint.images),
            selectinload(Complaint.events),
            selectinload(Complaint.department),
            selectinload(Complaint.reporter),
        )
        .order_by(*SORTS[sort])
        .limit(page_size)
        .offset((page - 1) * page_size)
    ).all()
    return total, rows


def render(db: Session, request: Request, viewer: Viewer, complaints: list[Complaint]) -> list[dict]:
    routes = {r.category: r.department_id for r in db.scalars(select(CategoryRoute))}
    return [complaint_view(c, viewer, str(request.base_url), routes) for c in complaints]


def render_one(db: Session, request: Request, viewer: Viewer, complaint: Complaint) -> dict:
    db.refresh(complaint)
    return render(db, request, viewer, [complaint])[0]


def store_image(upload: UploadFile, user: User, kind: ImageKind) -> ComplaintImage:
    filename = save_image(upload)
    name = re.split(r"[\\/]", upload.filename or "")[-1]
    name = "".join(ch for ch in name if ch.isprintable())[-100:]
    return ComplaintImage(
        uploader_id=user.id,
        kind=kind,
        filename=filename,
        original_name=name or "photo.jpg",
        size_bytes=image_path(filename).stat().st_size,
    )
