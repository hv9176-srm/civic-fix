"""Request and response shapes. The citizen ones follow docs/API_CONTRACT.md."""
from datetime import datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator, BaseModel, ConfigDict, EmailStr, Field, StringConstraints,
)

from .ai import Breakdown
from .models import Category, Role, Severity, Status


def text(low: int, high: int):
    return Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=low, max_length=high)
    ]


Name = text(2, 100)
Note = text(3, 500)
Password = Annotated[str, Field(min_length=8, max_length=128)]
Email = Annotated[EmailStr, AfterValidator(str.lower)]
Phone = Annotated[
    str, StringConstraints(strip_whitespace=True, pattern=r"^(\+?[0-9\s-]{10,16})?$")
]
StatusFilter = Literal[
    "submitted", "under_review", "assigned", "in_progress", "resolved", "rejected", "escalated"
]
Sort = Literal["newest", "priority_desc", "sla_asc"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Accounts ---


class DepartmentOut(ORM):
    id: str
    name: str


class RegisterIn(BaseModel):
    full_name: Name
    email: Email
    phone: Phone = ""
    password: Password


class LoginIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)


class PasswordIn(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: Password


class ForgotIn(BaseModel):
    email: str = Field(max_length=254)


class ResetIn(BaseModel):
    token: str = Field(max_length=100)
    new_password: Password


class MessageOut(BaseModel):
    detail: str


class PreferencesIn(BaseModel):
    default_anonymous: bool | None = None
    email_notifications: bool | None = None


class UserOut(BaseModel):
    id: str
    full_name: str
    email: str
    phone: str
    role: Role
    default_anonymous: bool
    email_notifications: bool
    department: DepartmentOut | None
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class StaffUserOut(ORM):
    id: int
    full_name: str
    email: str
    role: Role
    is_active: bool
    department: DepartmentOut | None
    created_at: datetime


class UserCreate(RegisterIn):
    role: Role
    department_id: str | None = None


class UserPatch(BaseModel):
    role: Role | None = None
    department_id: str | None = None
    is_active: bool | None = None


# --- Complaints ---


class UploadedImage(BaseModel):
    id: str
    url: str
    filename: str
    mime_type: str = "image/jpeg"
    size_bytes: int


class UploadsOut(BaseModel):
    images: list[UploadedImage]


class AnalyzeIn(BaseModel):
    title: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=2000)
    category_hint: Category | None = None
    image_ids: list[str] = Field(default=[], max_length=4)


class AnalysisOut(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    detected_category: Category
    category_confidence: float | None
    severity: Severity
    severity_reason: str
    priority_score: int
    priority_breakdown: Breakdown | None
    recommended_department_id: str | None
    summary: str
    model_version: str


class ComplaintIn(BaseModel):
    title: text(5, 120)
    description: text(10, 2000)
    category: Category | None = None
    auto_detect_category: bool = True
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    address: text(3, 400)
    landmark: text(0, 200) = ""
    is_anonymous: bool = True
    image_ids: list[str] = Field(default=[], max_length=4)


class ComplaintPatch(BaseModel):
    title: text(5, 120) | None = None
    description: text(10, 2000) | None = None
    landmark: text(0, 200) | None = None
    is_anonymous: bool | None = None


class CitizenNoteIn(BaseModel):
    message: text(1, 500)


class LocationOut(BaseModel):
    latitude: float
    longitude: float
    address: str
    landmark: str | None
    area_label: str


class ImageOut(BaseModel):
    id: str
    url: str
    filename: str
    uploaded_at: datetime


class ProofOut(BaseModel):
    before_image_url: str
    after_image_url: str
    note: str
    resolved_by_department: str
    resolved_at: datetime


class EventOut(BaseModel):
    id: str
    action: str
    label: str
    detail: str
    actor_role: str
    actor_label: str
    timestamp: datetime


class ComplaintOut(BaseModel):
    id: str
    reference_code: str
    title: str
    description: str
    category: Category
    status: Status
    is_anonymous: bool
    is_owner: bool
    reporter_display: str
    location: LocationOut
    images: list[ImageOut]
    ai_analysis: AnalysisOut
    department: DepartmentOut | None
    sla_deadline: datetime
    is_escalated: bool
    escalation_level: int
    escalation_reason: str | None
    resolution_proof: ProofOut | None
    timeline: list[EventOut]
    created_at: datetime
    updated_at: datetime


class SummaryOut(BaseModel):
    total: int
    active: int
    in_progress: int
    resolved: int
    escalated: int


class ComplaintList(BaseModel):
    items: list[ComplaintOut]
    total: int


class MyComplaints(ComplaintList):
    summary: SummaryOut


class MapItem(BaseModel):
    id: str
    reference_code: str
    title: str
    category: Category
    status: Status
    severity: Severity
    priority_score: int
    is_escalated: bool
    latitude: float
    longitude: float
    area_label: str
    reporter_display: str
    summary: str
    thumbnail_url: str | None
    department_name: str | None
    sla_deadline: datetime
    created_at: datetime
    has_resolution_proof: bool


class MapOut(BaseModel):
    items: list[MapItem]


# --- Staff ---


class AssignIn(BaseModel):
    department_id: str
    note: Note | None = None


class ReviewIn(BaseModel):
    category: Category | None = None
    severity: Severity | None = None
    priority_score: int | None = Field(default=None, ge=0, le=100)


class StatusIn(BaseModel):
    status: Literal["under_review", "in_progress", "rejected"]
    note: Note | None = None


class NoteIn(BaseModel):
    note: Note


class ReporterOut(ORM):
    full_name: str
    email: str
    phone: str


class DepartmentIn(BaseModel):
    name: Name


class RouteOut(ORM):
    category: Category
    department_id: str


class RouteIn(BaseModel):
    department_id: str


class AuditOut(BaseModel):
    id: int
    created_at: datetime
    actor_name: str | None
    actor_role: str
    action: str
    entity: str
    detail: dict
    ip: str | None


class AuditPage(BaseModel):
    total: int
    items: list[AuditOut]


class AuditCheck(BaseModel):
    valid: bool
    entries: int
    first_bad_id: int | None


class Agreement(BaseModel):
    """How often staff kept the automatic answer."""

    checked: int
    kept: int


class ModelInsight(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_version: str
    category: Agreement
    severity: Agreement


class CategoryChange(BaseModel):
    suggested: str
    corrected: str
    count: int


class InsightsOut(BaseModel):
    models: list[ModelInsight]
    category_changes: list[CategoryChange]
    resolved: int
    resolved_on_time: int
    median_hours_to_assign: float | None
    median_hours_to_resolve: float | None
    hours_to_resolve_90th: float | None
    escalated_ever: int
    total: int


class StatsOut(BaseModel):
    total: int
    open: int
    escalated: int
    unassigned: int
    resolved: int
    average_resolution_hours: float | None
    by_status: dict[str, int]
    by_category: dict[str, int]
    by_department: dict[str, int]
