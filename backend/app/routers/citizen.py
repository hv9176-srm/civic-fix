from typing import Annotated

from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session, selectinload

from .. import ai, audit, security, workflow
from ..config import settings
from ..images import delete_images, image_path, link_is_valid, signed_url
from ..models import (
    CLOSED, Category, Complaint, ComplaintImage, ImageKind, Severity, Status, User, utcnow,
)
from ..schemas import (
    AnalysisOut, AnalyzeIn, CitizenNoteIn, ComplaintIn, ComplaintOut, ComplaintPatch, MapOut,
    MyComplaints, Sort, StatusFilter, UploadsOut,
)
from ..security import DB, Citizen, ClientIP, OptionalUser
from ..views import CATEGORY_LABELS, map_view
from .common import expect_status, filtered, find, page_of, render, render_one, store_image

router = APIRouter()


PHOTO_GONE = "A photo is no longer available. Please upload it again."


def own_uploads(db: Session, user: User, ids: list[str]) -> list[ComplaintImage]:
    """The user's uploads that no complaint uses yet."""
    ids = list(dict.fromkeys(ids))
    images = db.scalars(
        select(ComplaintImage)
        .where(
            ComplaintImage.id.in_(ids),
            ComplaintImage.uploader_id == user.id,
            ComplaintImage.complaint_id.is_(None),
        )
        .order_by(ComplaintImage.created_at)
    ).all()
    if len(images) != len(ids):
        raise HTTPException(400, PHOTO_GONE)
    return list(images)


def add_analysis_events(db: Session, complaint: Complaint, result: ai.Analysis) -> None:
    confidence = result.category_confidence
    sure = f" ({confidence:.0%} confidence)" if confidence is not None else ""
    workflow.add_event(
        db, complaint, "AI_ANALYZED",
        "Automatic check completed" if result.from_rules else "AI analysis completed",
        detail=f"Classified as {CATEGORY_LABELS[result.detected_category]}{sure} · "
        f"{result.severity.value.title()} severity · Priority {result.priority_score}/100.",
        actor_label="CivicFix System" if result.from_rules else "CivicFix AI",
    )


@router.post("/uploads/images", response_model=UploadsOut, status_code=201, tags=["citizen"])
def upload_images(
    user: Citizen, db: DB, request: Request, files: Annotated[list[UploadFile], File()]
):
    """Upload 1 to 4 photos, then pass their ids to POST /complaints."""
    if len(files) > settings.max_images:
        raise HTTPException(400, f"You can attach up to {settings.max_images} photos.")
    security.actions_by_user.hit(f"upload|{user.id}")
    images: list[ComplaintImage] = []
    try:
        for upload in files:
            images.append(store_image(upload, user, ImageKind.report))
        db.add_all(images)
        db.commit()
    except Exception:
        delete_images([image.filename for image in images])
        raise
    return {
        "images": [
            {
                "id": i.id,
                "url": signed_url(str(request.base_url), i.filename),
                "filename": i.original_name,
                "size_bytes": i.size_bytes,
            }
            for i in images
        ]
    }


@router.get("/media/{filename}", response_class=FileResponse, tags=["public"])
def media(filename: str, expires: int, signature: str):
    """Photos open only through the temporary links given out in other responses."""
    if not link_is_valid(filename, expires, signature) or not image_path(filename).is_file():
        raise HTTPException(404, "Photo not found, or the link has expired.")
    return FileResponse(
        image_path(filename),
        media_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.post("/ai/analyze", response_model=AnalysisOut, tags=["citizen"])
def analyze_preview(body: AnalyzeIn, user: Citizen, db: DB):
    """Preview only; nothing is saved. Image links are not accepted, only uploaded image_ids."""
    security.actions_by_user.hit(f"analyze|{user.id}")
    images = own_uploads(db, user, body.image_ids)
    result = ai.analyze(
        body.title, body.description, body.category_hint, [image_path(i.filename) for i in images]
    )
    department = workflow.department_for(db, result.detected_category)
    return {**result.model_dump(), "recommended_department_id": department}


@router.post("/complaints", response_model=ComplaintOut, status_code=201, tags=["citizen"])
def create_complaint(body: ComplaintIn, user: Citizen, db: DB, ip: ClientIP, request: Request):
    if not body.auto_detect_category and not body.category:
        raise HTTPException(400, "Choose a category or turn on automatic detection.")
    security.complaints_by_user.hit(str(user.id))
    images = own_uploads(db, user, body.image_ids)
    complaint = Complaint(
        reporter_id=user.id,
        category=body.category,
        auto_category=body.auto_detect_category,
        status=Status.submitted,
        created_at=utcnow(),
        **body.model_dump(
            include={
                "title", "description", "latitude", "longitude", "address", "landmark",
                "is_anonymous",
            }
        ),
    )
    result = workflow.analyze(complaint, images)
    db.add(complaint)
    db.flush()
    complaint.reference_code = f"CFX-{complaint.created_at.year}-{1000 + complaint.id}"
    # Checked again while saving, in case the same photos were just used by another request.
    claimed = db.execute(
        update(ComplaintImage)
        .where(
            ComplaintImage.id.in_([image.id for image in images]),
            ComplaintImage.complaint_id.is_(None),
        )
        .values(complaint_id=complaint.id)
    ).rowcount
    if claimed != len(images):
        raise HTTPException(400, PHOTO_GONE)
    photos = f"{len(images)} photo{'' if len(images) == 1 else 's'} and " if images else ""
    workflow.add_event(
        db, complaint, "COMPLAINT_SUBMITTED", "Complaint submitted", user,
        f"Submitted with {photos}a location pin.",
    )
    add_analysis_events(db, complaint, result)
    audit.record(db, "complaint.submitted", complaint.reference_code, user, ip)
    db.commit()
    return render_one(db, request, "owner", complaint)


Search = Annotated[str | None, Query(max_length=100)]


@router.get("/complaints/mine", response_model=MyComplaints, tags=["citizen"])
def my_complaints(
    user: Citizen,
    db: DB,
    request: Request,
    status: StatusFilter | None = None,
    category: Category | None = None,
    severity: Severity | None = None,
    search: Search = None,
    sort: Sort = "newest",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 100,
):
    mine = Complaint.reporter_id == user.id
    counts = dict(
        db.execute(
            select(Complaint.status, func.count()).where(mine).group_by(Complaint.status)
        ).all()
    )
    query = filtered(select(Complaint).where(mine), status, category, severity, search)
    total, rows = page_of(db, query, sort, page, page_size)
    return {
        "items": render(db, request, "owner", rows),
        "total": total,
        "summary": {
            "total": sum(counts.values()),
            "active": sum(n for s, n in counts.items() if s not in CLOSED),
            "in_progress": counts.get(Status.assigned, 0) + counts.get(Status.in_progress, 0),
            "resolved": counts.get(Status.resolved, 0),
            "escalated": db.scalar(
                select(func.count()).where(
                    mine, Complaint.escalation_level > 0, Complaint.status.not_in(CLOSED)
                )
            ),
        },
    }


@router.get("/complaints/{complaint_id}", response_model=ComplaintOut, tags=["public"])
def read_complaint(complaint_id: str, user: OptionalUser, db: DB, request: Request):
    """Full details for the reporter. Everyone else gets the reduced public version."""
    complaint = find(db, complaint_id)
    if user and user.id == complaint.reporter_id:
        return render_one(db, request, "owner", complaint)
    if complaint.status == Status.rejected:
        raise HTTPException(404, "Complaint not found.")
    return render_one(db, request, "public", complaint)


@router.patch("/complaints/{complaint_id}", response_model=ComplaintOut, tags=["citizen"])
def edit_complaint(
    complaint_id: str, body: ComplaintPatch, user: Citizen, db: DB, ip: ClientIP, request: Request
):
    """Only before review starts. Changed text is analysed again."""
    complaint = find(db, complaint_id, Complaint.reporter_id == user.id, lock=True)
    expect_status(complaint, Status.submitted)
    changed = [
        field
        for field, value in body.model_dump(exclude_none=True).items()
        if getattr(complaint, field) != value
    ]
    if changed:
        for field in changed:
            setattr(complaint, field, getattr(body, field))
        workflow.add_event(
            db, complaint, "COMPLAINT_UPDATED", "Complaint details updated", user,
            "Updated before municipal review.",
        )
        if {"title", "description"} & set(changed):
            level, next_step = complaint.escalation_level, complaint.next_escalation_at
            result = workflow.analyze(complaint, complaint.images)
            if level:
                # Editing must not clear a deadline that was already missed.
                complaint.escalation_level, complaint.next_escalation_at = level, next_step
            add_analysis_events(db, complaint, result)
        audit.record(
            db, "complaint.edited", complaint.reference_code, user, ip, fields=", ".join(changed)
        )
        db.commit()
    return render_one(db, request, "owner", complaint)


@router.delete("/complaints/{complaint_id}", status_code=204, tags=["citizen"])
def withdraw_complaint(complaint_id: str, user: Citizen, db: DB, ip: ClientIP):
    """Permanently removes the complaint and its photos. Only before review starts."""
    complaint = find(db, complaint_id, Complaint.reporter_id == user.id, lock=True)
    expect_status(complaint, Status.submitted)
    filenames = [image.filename for image in complaint.images]
    audit.record(db, "complaint.withdrawn", complaint.reference_code, user, ip)
    db.delete(complaint)
    db.commit()
    delete_images(filenames)


@router.post("/complaints/{complaint_id}/notes", response_model=ComplaintOut, tags=["citizen"])
def add_note(complaint_id: str, body: CitizenNoteIn, user: Citizen, db: DB, request: Request):
    security.actions_by_user.hit(f"note|{user.id}")
    complaint = find(db, complaint_id, Complaint.reporter_id == user.id, lock=True)
    workflow.add_event(
        db, complaint, "CITIZEN_NOTE", "Follow-up note from citizen", user, body.message
    )
    db.commit()
    return render_one(db, request, "owner", complaint)


@router.get("/issues/map", response_model=MapOut, tags=["public"])
def issue_map(
    user: OptionalUser,
    db: DB,
    request: Request,
    category: Category | None = None,
    status: StatusFilter | None = None,
    severity: Severity | None = None,
    search: Search = None,
    mine_only: bool = False,
    south: Annotated[float, Query(ge=-90, le=90)] = -90,
    north: Annotated[float, Query(ge=-90, le=90)] = 90,
    west: Annotated[float, Query(ge=-180, le=180)] = -180,
    east: Annotated[float, Query(ge=-180, le=180)] = 180,
):
    """No login needed unless mine_only=true. Shows the newest 1000 matches."""
    if mine_only and not user:
        raise HTTPException(401, "Please sign in to see your reports.")
    # Filter on the rounded position, because filtering on the exact one would let someone
    # narrow the box step by step and recover it.
    lat, lng = func.round(Complaint.latitude * 1000), func.round(Complaint.longitude * 1000)
    query = select(Complaint).where(
        lat.between(south * 1000, north * 1000), lng.between(west * 1000, east * 1000)
    )
    if mine_only:
        query = filtered(
            query.where(Complaint.reporter_id == user.id), status, category, severity, search
        )
    else:
        query = filtered(
            query.where(Complaint.status != Status.rejected), status, category, severity
        )
        if search and search.strip():
            # Search only what the public can see, or results would reveal hidden text.
            term = search.strip()
            matching = [c for c, name in CATEGORY_LABELS.items() if term.lower() in name.lower()]
            options = [
                Complaint.reference_code.icontains(term, autoescape=True),
                Complaint.category.in_(matching),
            ]
            if settings.public_details:
                options.append(Complaint.title.icontains(term, autoescape=True))
            query = query.where(or_(*options))
    rows = db.scalars(
        query.options(
            selectinload(Complaint.images),
            selectinload(Complaint.department),
            selectinload(Complaint.reporter),
        )
        .order_by(Complaint.id.desc())
        .limit(1000)
    )
    viewer = "owner" if mine_only else "public"
    return {"items": [map_view(c, viewer, str(request.base_url)) for c in rows]}
