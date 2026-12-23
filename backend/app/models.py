import enum
import secrets
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Enum, ForeignKey, String, Text, TypeDecorator
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UTCDateTime(TypeDecorator):
    """Always returns timezone-aware UTC, including on SQLite, which drops the timezone."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        return value.astimezone(timezone.utc) if value else None

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


class Role(str, enum.Enum):
    citizen = "citizen"
    official = "official"
    admin = "admin"


class Category(str, enum.Enum):
    pothole = "pothole"
    garbage = "garbage"
    damaged_road = "damaged_road"
    streetlight = "streetlight"
    drainage = "drainage"
    other = "other"


class Severity(str, enum.Enum):
    low = "low"
    medium = "medium"
    high = "high"
    critical = "critical"


class Status(str, enum.Enum):
    submitted = "submitted"
    under_review = "under_review"
    assigned = "assigned"
    in_progress = "in_progress"
    resolved = "resolved"
    rejected = "rejected"


CLOSED = (Status.resolved, Status.rejected)


class ImageKind(str, enum.Enum):
    report = "report"
    before = "before"
    after = "after"


def text_enum(cls):
    # Stored as plain text so adding a value later needs no database type change.
    return Enum(cls, native_enum=False, length=20, values_callable=lambda e: [m.value for m in e])


class Department(Base):
    __tablename__ = "departments"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)  # e.g. "roads"
    name: Mapped[str] = mapped_column(String(100), unique=True)


class CategoryRoute(Base):
    """Which department handles which category."""

    __tablename__ = "category_routes"
    category: Mapped[Category] = mapped_column(text_enum(Category), primary_key=True)
    department_id: Mapped[str] = mapped_column(ForeignKey("departments.id"))


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    phone: Mapped[str] = mapped_column(String(20), default="")
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[Role] = mapped_column(text_enum(Role), default=Role.citizen)
    department_id: Mapped[str | None] = mapped_column(ForeignKey("departments.id"))
    default_anonymous: Mapped[bool] = mapped_column(default=True)
    email_notifications: Mapped[bool] = mapped_column(default=True)
    is_active: Mapped[bool] = mapped_column(default=True)
    # Raising this number invalidates every token already issued to the user.
    token_version: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    department: Mapped[Department | None] = relationship()


class PasswordReset(Base):
    __tablename__ = "password_resets"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)


def random_id(prefix: str):
    return lambda: f"{prefix}_{secrets.token_hex(8)}"


class Complaint(Base):
    __tablename__ = "complaints"
    # Without this SQLite reuses the number of a withdrawn complaint.
    __table_args__ = {"sqlite_autoincrement": True}
    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(30), unique=True, default=random_id("cmp"))
    # CFX-2026-1001. Built from the row number, so it is set right after the insert.
    reference_code: Mapped[str | None] = mapped_column(String(20), unique=True)
    reporter_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    is_anonymous: Mapped[bool] = mapped_column(default=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text)
    latitude: Mapped[float]
    longitude: Mapped[float]
    address: Mapped[str] = mapped_column(String(400))
    landmark: Mapped[str] = mapped_column(String(200), default="")

    # Current values; an admin may correct them. `ai` keeps the original analysis.
    category: Mapped[Category] = mapped_column(text_enum(Category), index=True)
    auto_category: Mapped[bool] = mapped_column(default=True)
    severity: Mapped[Severity] = mapped_column(text_enum(Severity))
    priority_score: Mapped[int]
    ai: Mapped[dict] = mapped_column(JSON)

    status: Mapped[Status] = mapped_column(text_enum(Status), default=Status.submitted, index=True)
    department_id: Mapped[str | None] = mapped_column(ForeignKey("departments.id"), index=True)
    escalation_level: Mapped[int] = mapped_column(default=0)
    due_at: Mapped[datetime] = mapped_column(UTCDateTime)
    next_escalation_at: Mapped[datetime | None] = mapped_column(UTCDateTime, index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    resolution_note: Mapped[str] = mapped_column(String(500), default="")

    reporter: Mapped[User] = relationship()
    department: Mapped[Department | None] = relationship()
    images: Mapped[list["ComplaintImage"]] = relationship(
        order_by="ComplaintImage.created_at", cascade="all, delete-orphan"
    )
    events: Mapped[list["StatusEvent"]] = relationship(
        order_by="StatusEvent.id", cascade="all, delete-orphan"
    )

    @property
    def escalated(self) -> bool:
        return self.escalation_level > 0 and self.status not in CLOSED


class ComplaintImage(Base):
    __tablename__ = "complaint_images"
    id: Mapped[str] = mapped_column(String(30), primary_key=True, default=random_id("img"))
    uploader_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    # Empty between the upload and the complaint that uses it.
    complaint_id: Mapped[int | None] = mapped_column(ForeignKey("complaints.id"), index=True)
    kind: Mapped[ImageKind] = mapped_column(text_enum(ImageKind))
    filename: Mapped[str] = mapped_column(String(60), unique=True)
    original_name: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class StatusEvent(Base):
    """The timeline a citizen sees. Details here are visible to the reporter."""

    __tablename__ = "status_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id"), index=True)
    action: Mapped[str] = mapped_column(String(30))
    label: Mapped[str] = mapped_column(String(150))
    detail: Mapped[str] = mapped_column(String(500), default="")
    actor_role: Mapped[str] = mapped_column(String(20))
    actor_label: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    actor_role: Mapped[str] = mapped_column(String(20))
    action: Mapped[str] = mapped_column(String(50), index=True)
    entity: Mapped[str] = mapped_column(String(60), index=True)
    detail: Mapped[dict] = mapped_column(JSON)
    ip: Mapped[str | None] = mapped_column(String(45))
    previous_hash: Mapped[str] = mapped_column(String(64))
    entry_hash: Mapped[str] = mapped_column(String(64))

    actor: Mapped[User | None] = relationship()


class AuditHead(Base):
    """One row holding the end of the audit chain; updating it serialises writers."""

    __tablename__ = "audit_head"
    id: Mapped[int] = mapped_column(primary_key=True)
    entries: Mapped[int] = mapped_column(default=0)
    last_hash: Mapped[str] = mapped_column(String(64))
