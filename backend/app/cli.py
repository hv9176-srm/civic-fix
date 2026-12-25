"""Usage: python -m app.cli create-admin | seed-demo"""
import sys
import uuid
from datetime import timedelta
from getpass import getpass

from pathlib import Path

from PIL import Image, ImageDraw
from pydantic import ValidationError
from sqlalchemy import select

from . import ai, audit, workflow
from .config import BACKEND_DIR, settings
from .db import SessionLocal
from .images import image_path
from .models import (
    Complaint, ComplaintImage, Department, ImageKind, Role, Status, User, utcnow,
)
from .schemas import RegisterIn
from .security import hasher
from .setup_db import init_db


def add_user(db, name, email, password, role, department_id=None) -> User:
    user = User(
        full_name=name, email=email, password_hash=hasher.hash(password), role=role,
        department_id=department_id,
    )
    db.add(user)
    db.flush()
    audit.record(db, "user.created", f"user:{user.id}", None, None, role=role.value, via="cli")
    return user


def create_admin() -> None:
    name, email = input("Name: "), input("Email: ")
    password = getpass("Password (8+ characters): ")
    if password != getpass("Repeat password: "):
        raise SystemExit("Passwords do not match.")
    try:
        data = RegisterIn(full_name=name, email=email, password=password)
    except ValidationError as error:
        raise SystemExit("\n".join(f"{e['loc'][0]}: {e['msg']}" for e in error.errors())) from None
    with SessionLocal() as db:
        if db.scalar(select(User.id).where(User.email == data.email)):
            raise SystemExit("An account with this email already exists.")
        add_user(db, data.full_name, data.email, data.password, Role.admin)
        db.commit()
    print("Admin created.")


SAMPLES = [
    # title, description, latitude, longitude, address, hours ago, final status
    ("Deep pothole near school gate", "A deep pothole near the school gate caused a scooter accident today.", 12.9719, 77.6101, "MG Road, Ashok Nagar, Bengaluru", 80, Status.submitted),
    ("Garbage pile not collected", "Garbage has not been collected for four days and smells bad.", 12.9784, 77.6408, "100 Feet Road, Indiranagar, Bengaluru", 30, Status.assigned),
    ("Streetlight not working", "The streetlight at the bus stop has been off for a week.", 12.9763, 77.5929, "Kasturba Road, Bengaluru", 110, Status.in_progress),
    ("Overflowing drain", "The drain is overflowing onto the footpath after the rain.", 12.9352, 77.6245, "80 Feet Road, Koramangala, Bengaluru", 5, Status.under_review),
    ("Small crack in road", "There is a small crack across the road surface.", 12.9612, 77.5754, "KR Road, Basavanagudi, Bengaluru", 12, Status.submitted),
    ("Pothole at the junction", "There is a pothole at the junction that slows down traffic.", 12.9698, 77.5988, "Residency Road, Bengaluru", 60, Status.resolved),
]


DEMO_IMAGES_DIR = BACKEND_DIR.parent / "frontend" / "public" / "demo"
DEMO_PHOTO_MAP = {
    "Deep pothole near school gate": "pothole_before.jpg",
    "Garbage pile not collected": "garbage_overflow.jpg",
    "Streetlight not working": "broken_streetlight.jpg",
    "Pothole at the junction": "pothole_before.jpg",
    "before repair": "pothole_before.jpg",
    "after repair": "pothole_after.jpg",
}


def sample_image(db, complaint, user, kind, text) -> None:
    filename = f"{uuid.uuid4().hex}.jpg"
    source_name = DEMO_PHOTO_MAP.get(text)
    source_path = DEMO_IMAGES_DIR / source_name if source_name else None
    if source_path and source_path.is_file():
        with Image.open(source_path) as img:
            picture = img.convert("RGB")
            picture.thumbnail((1280, 960))
            picture.save(image_path(filename), "JPEG", quality=88)
        original_name = source_name
    else:
        picture = Image.new("RGB", (800, 500), (92, 104, 112))
        ImageDraw.Draw(picture).text((40, 230), f"SAMPLE IMAGE: {text}", fill="white", font_size=28)
        picture.save(image_path(filename), "JPEG")
        original_name = "sample.jpg"
    db.add(
        ComplaintImage(
            complaint_id=complaint.id, uploader_id=user.id, kind=kind, filename=filename,
            original_name=original_name, size_bytes=image_path(filename).stat().st_size,
        )
    )
    db.flush()


def seed_demo() -> None:
    """Demo accounts and sample complaints for development. Never run on a real deployment."""
    if len(settings.demo_password) < 10:
        raise SystemExit("Set DEMO_PASSWORD (10+ characters) in .env first.")
    with SessionLocal() as db:
        if db.scalar(select(User.id).where(User.email == "admin@example.com")):
            raise SystemExit("Demo data already exists.")
        password = settings.demo_password
        admin = add_user(db, "Demo Admin", "admin@example.com", password, Role.admin)
        citizen = add_user(db, "Demo Citizen", "citizen@example.com", password, Role.citizen)
        for name in ("roads", "sanitation", "electrical", "drainage"):
            add_user(db, f"Demo {name.title()} Official", f"{name}@example.com", password,
                     Role.official, name)
        settings.upload_dir.mkdir(parents=True, exist_ok=True)
        for title, text, lat, lng, address, age, final in SAMPLES:
            created = utcnow() - timedelta(hours=age)
            complaint = Complaint(
                reporter_id=citizen.id, title=title, description=text, latitude=lat, longitude=lng,
                address=address, auto_category=True, status=Status.submitted, created_at=created,
            )
            result = ai.analyze_with_rules(title, text)
            complaint.category = result.detected_category
            complaint.severity = result.severity
            complaint.priority_score = result.priority_score
            complaint.ai = result.model_dump(mode="json")
            workflow.set_deadline(complaint, created)
            db.add(complaint)
            db.flush()
            complaint.reference_code = f"CFX-{created.year}-{1000 + complaint.id}"
            sample_image(db, complaint, citizen, ImageKind.report, title)
            workflow.add_event(db, complaint, "COMPLAINT_SUBMITTED", "Complaint submitted", citizen)
            if final == Status.under_review:
                workflow.add_event(db, complaint, "UNDER_REVIEW", "Under municipal review", admin)
            if final in (Status.assigned, Status.in_progress, Status.resolved):
                complaint.department_id = workflow.department_for(db, complaint.category)
                name = db.get(Department, complaint.department_id).name
                workflow.add_event(db, complaint, "ASSIGNED", f"Assigned to {name}", admin)
            if final in (Status.in_progress, Status.resolved):
                workflow.add_event(db, complaint, "IN_PROGRESS", "Work in progress", admin)
            if final == Status.resolved:
                sample_image(db, complaint, admin, ImageKind.before, "before repair")
                sample_image(db, complaint, admin, ImageKind.after, "after repair")
                complaint.resolution_note = "Sample: the pothole was filled and levelled."
                complaint.resolved_at = utcnow() - timedelta(hours=20)
                complaint.next_escalation_at = None
                workflow.add_event(db, complaint, "RESOLVED", "Issue resolved", admin)
            complaint.status = final
            audit.record(db, "complaint.seeded", complaint.reference_code, None, None, status=final.value)
        db.commit()
    print("Demo data added. The demo accounts use DEMO_PASSWORD from .env.")


COMMANDS = {"create-admin": create_admin, "seed-demo": seed_demo}

if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in COMMANDS:
        raise SystemExit(__doc__)
    init_db()
    COMMANDS[sys.argv[1]]()
