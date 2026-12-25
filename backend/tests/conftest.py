import io
import os
import tempfile
from pathlib import Path

# Must be set before the app is imported. TEST_DATABASE_URL lets the suite run on PostgreSQL;
# that database is wiped before each test, so never point it at real data.
_dir = Path(tempfile.mkdtemp(prefix="civicfix-test-"))
os.environ.update(
    DATABASE_URL=os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{(_dir / 'test.db').as_posix()}",
    UPLOAD_DIR=str(_dir / "uploads"),
    JWT_SECRET="test-jwt-secret-" + "x" * 32,
    AUDIT_SECRET="test-audit-secret-" + "x" * 32,
    AI_ANALYZER="",
    OUTBOX_DIR=str(_dir / "outbox"),
    SMTP_HOST="",
    PUBLIC_DETAILS="false",
)

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select

from app import security
from app.db import Base, SessionLocal, engine
from app.main import app
from app.models import Category, CategoryRoute, Role, User
from app.setup_db import init_db

PASSWORD = "correct-horse-battery"
PASSWORD_HASH = security.hasher.hash(PASSWORD)


@pytest.fixture(autouse=True)
def fresh_state():
    Base.metadata.drop_all(engine)
    init_db()
    for limiter in (
        security.login_by_account, security.login_by_ip, security.register_by_ip,
        security.complaints_by_user, security.actions_by_user,
        security.resets_by_ip, security.resets_by_account,
    ):
        limiter.hits.clear()


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def client():
    # Not entered as a context manager, so the background escalation loop stays off.
    return TestClient(app)


@pytest.fixture
def departments(db):
    return {r.category.value: r.department_id for r in db.scalars(select(CategoryRoute))}


class Person:
    def __init__(self, client, user):
        self.client, self.id, self.email = client, user.id, user.email
        self.headers = {"Authorization": f"Bearer {security.create_token(user)}"}

    def request(self, method, path, **kwargs):
        return self.client.request(method, f"/api/v1{path}", headers=self.headers, **kwargs)

    def get(self, path, **kwargs):
        return self.request("GET", path, **kwargs)

    def post(self, path, **kwargs):
        return self.request("POST", path, **kwargs)

    def delete(self, path, **kwargs):
        return self.request("DELETE", path, **kwargs)

    def patch(self, path, **kwargs):
        return self.request("PATCH", path, **kwargs)


@pytest.fixture
def person(client, db):
    def make(email, role=Role.citizen, department_id=None):
        user = User(
            full_name=email.split("@")[0].title(), email=email, password_hash=PASSWORD_HASH, role=role,
            department_id=department_id,
        )
        db.add(user)
        db.commit()
        return Person(client, user)

    return make


@pytest.fixture
def citizen(person):
    return person("citizen@example.com")


@pytest.fixture
def admin(person):
    return person("admin@example.com", Role.admin)


@pytest.fixture
def roads(person, departments):
    return person("roads@example.com", Role.official, departments["pothole"])


@pytest.fixture
def sanitation(person, departments):
    return person("sanitation@example.com", Role.official, departments["garbage"])


def picture(fmt="JPEG", size=(60, 40), **save):
    out = io.BytesIO()
    Image.new("RGB", size, "gray").save(out, fmt, **save)
    return out.getvalue()


def upload(who, *images):
    files = [("files", (f"p{n}.jpg", data, "image/jpeg")) for n, data in enumerate(images)]
    return who.post("/uploads/images", files=files)


DETAILS = {
    "title": "Pothole on main street",
    "description": "There is a pothole in front of the shop.",
    "latitude": 12.823456,
    "longitude": 80.045678,
    "address": "12 Shop Lane, Potheri, Chennai",
    "landmark": "Blue gate",
}


def submit(who, photos=1, **fields):
    ids = [i["id"] for i in upload(who, *[picture()] * photos).json()["images"]] if photos else []
    return who.post("/complaints", json={**DETAILS, "image_ids": ids, **fields})


@pytest.fixture
def complaint(citizen):
    response = submit(citizen)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def assign(admin, complaint, department="roads"):
    return admin.patch(f"/admin/complaints/{complaint}/assign", json={"department_id": department})


def set_status(who, complaint, status, note=None):
    body = {"status": status, "note": note}
    return who.patch(f"/admin/complaints/{complaint}/status", json=body)


def resolve(who, complaint, **kwargs):
    return who.post(f"/admin/complaints/{complaint}/resolution-proof", files=proof(), **kwargs)


def local(url):
    return url.replace("http://testserver", "")


def proof():
    return {
        "before": ("b.jpg", picture(), "image/jpeg"),
        "after": ("a.jpg", picture(), "image/jpeg"),
    }
