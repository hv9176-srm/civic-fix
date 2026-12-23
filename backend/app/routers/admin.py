import re
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from .. import audit
from ..models import (
    CLOSED, AuditLog, Category, CategoryRoute, Complaint, Department, Role, Status, User,
)
from ..schemas import (
    AuditCheck, AuditPage, DepartmentIn, DepartmentOut, RouteIn, RouteOut, StatsOut, StaffUserOut,
    UserCreate, UserPatch,
)
from ..security import DB, Admin, ClientIP, Staff, hasher
from ..workflow import escalate_overdue
from .common import staff_scope

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/stats", response_model=StatsOut)
def stats(user: Staff, db: DB):
    """Admins see everything; officials see their own department."""
    scope = staff_scope(user)

    def count(*conditions) -> int:
        return db.scalar(select(func.count(Complaint.id)).where(scope, *conditions))

    def grouped(column) -> dict:
        rows = db.execute(select(column, func.count(Complaint.id)).where(scope).group_by(column))
        return {getattr(key, "value", key): n for key, n in rows}

    is_open = Complaint.status.not_in(CLOSED)
    resolved = db.execute(
        select(Complaint.created_at, Complaint.resolved_at).where(
            scope, Complaint.status == Status.resolved
        )
    ).all()
    hours = [(end - begin).total_seconds() / 3600 for begin, end in resolved]
    by_department = db.execute(
        select(Department.name, func.count(Complaint.id))
        .join(Complaint, Complaint.department_id == Department.id)
        .where(scope)
        .group_by(Department.name)
    )
    return StatsOut(
        total=count(),
        open=count(is_open),
        escalated=count(is_open, Complaint.escalation_level > 0),
        unassigned=count(is_open, Complaint.department_id.is_(None)),
        resolved=len(resolved),
        average_resolution_hours=round(sum(hours) / len(hours), 1) if hours else None,
        by_status=grouped(Complaint.status),
        by_category=grouped(Complaint.category),
        by_department={name: n for name, n in by_department},
    )


@router.post("/escalations/run")
def run_escalations(user: Admin, db: DB) -> dict[str, int]:
    """Runs automatically on a timer; this triggers it immediately."""
    return {"escalated": escalate_overdue(db)}


# --- Departments and category routing ---


@router.get("/departments", response_model=list[DepartmentOut])
def list_departments(user: Staff, db: DB):
    return db.scalars(select(Department).order_by(Department.name)).all()


@router.post("/departments", response_model=DepartmentOut, status_code=201)
def create_department(body: DepartmentIn, user: Admin, db: DB, ip: ClientIP):
    slug = re.sub(r"[^a-z0-9]+", "-", body.name.lower()).strip("-")[:40]
    if not slug:
        raise HTTPException(400, "Use letters or numbers in the name.")
    department = Department(id=slug, name=body.name)
    db.add(department)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "A department with this name already exists.") from None
    audit.record(db, "department.created", f"department:{department.id}", user, ip, name=body.name)
    db.commit()
    return department


@router.get("/routes", response_model=list[RouteOut])
def list_routes(user: Staff, db: DB):
    return db.scalars(select(CategoryRoute)).all()


@router.put("/routes/{category}", response_model=RouteOut)
def set_route(category: Category, body: RouteIn, user: Admin, db: DB, ip: ClientIP):
    """Choose which department is suggested for a category."""
    if not db.get(Department, body.department_id):
        raise HTTPException(400, "Unknown department.")
    route = db.merge(CategoryRoute(category=category, department_id=body.department_id))
    audit.record(
        db, "route.changed", f"category:{category.value}", user, ip, department=body.department_id
    )
    db.commit()
    return route


# --- Users ---


def check_department(db: Session, role: Role, department_id: str | None) -> None:
    if role == Role.official:
        if not department_id or not db.get(Department, department_id):
            raise HTTPException(400, "An official needs a valid department.")
    elif department_id is not None:
        raise HTTPException(400, "Only officials belong to a department.")


@router.get("/users", response_model=list[StaffUserOut])
def list_users(
    user: Admin,
    db: DB,
    role: Role | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    query = select(User).options(joinedload(User.department)).order_by(User.id)
    if role:
        query = query.where(User.role == role)
    return db.scalars(query.limit(limit).offset(offset)).all()


@router.post("/users", response_model=StaffUserOut, status_code=201)
def create_user(body: UserCreate, user: Admin, db: DB, ip: ClientIP):
    check_department(db, body.role, body.department_id)
    created = User(
        full_name=body.full_name,
        email=body.email,
        phone=body.phone,
        password_hash=hasher.hash(body.password),
        role=body.role,
        department_id=body.department_id,
    )
    db.add(created)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "An account with this email already exists.") from None
    audit.record(
        db, "user.created", f"user:{created.id}", user, ip,
        role=body.role.value, department=body.department_id,
    )
    db.commit()
    return created


@router.patch("/users/{user_id}", response_model=StaffUserOut)
def update_user(user_id: int, body: UserPatch, user: Admin, db: DB, ip: ClientIP):
    """Change role, department or active state. Also ends that user's sessions."""
    if user_id == user.id:
        # Guarantees there is always at least one working admin.
        raise HTTPException(409, "You cannot change your own access.")
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found.")
    role = body.role or target.role
    department_id = (
        body.department_id if "department_id" in body.model_fields_set else target.department_id
    )
    if role != Role.official and "department_id" not in body.model_fields_set:
        department_id = None
    check_department(db, role, department_id)
    active = target.is_active if body.is_active is None else body.is_active
    changes = {}
    for field, new in (("role", role), ("department_id", department_id), ("is_active", active)):
        old = getattr(target, field)
        if old != new:
            changes[field] = [getattr(old, "value", old), getattr(new, "value", new)]
            setattr(target, field, new)
    if changes:
        target.token_version += 1
        audit.record(db, "user.updated", f"user:{target.id}", user, ip, **changes)
        db.commit()
        db.refresh(target)
    return target


# --- Audit trail ---


@router.get("/audit-logs", response_model=AuditPage)
def list_audit(
    user: Admin,
    db: DB,
    action: Annotated[str | None, Query(max_length=50)] = None,
    entity: Annotated[str | None, Query(max_length=60)] = None,
    since: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    query = select(AuditLog)
    if action:
        query = query.where(AuditLog.action.startswith(action, autoescape=True))
    if entity:
        query = query.where(AuditLog.entity == entity)
    if since:
        query = query.where(AuditLog.created_at >= since)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(
        query.options(joinedload(AuditLog.actor))
        .order_by(AuditLog.id.desc()).limit(limit).offset(offset)
    ).all()
    items = [
        {
            **{k: getattr(r, k) for k in (
                "id", "created_at", "actor_role", "action", "entity", "detail", "ip"
            )},
            "actor_name": r.actor.full_name if r.actor else None,
        }
        for r in rows
    ]
    return {"total": total, "items": items}


@router.get("/audit-logs/verify", response_model=AuditCheck)
def verify_audit(user: Admin, db: DB):
    """Checks that no audit entry was edited or deleted directly in the database."""
    return audit.verify(db)
