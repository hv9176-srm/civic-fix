import jwt
import pytest
from conftest import PASSWORD

from app.config import settings
from app.models import AuditLog, User

NEW = {"full_name": "Asha", "phone": "+91 98765 43210", "email": "Asha@Example.com", "password": "a-long-password"}


def login(client, email, password=PASSWORD):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def test_register_login_and_me(client, db):
    created = client.post("/api/v1/auth/register", json=NEW)
    assert created.status_code == 201
    assert created.json()["user"]["role"] == "citizen"
    assert "password" not in created.text
    assert db.get(User, int(created.json()["user"]["id"][4:])).password_hash.startswith("$argon2id$")
    assert created.json()["expires_in"] == 7200
    token = login(client, "ASHA@example.com", NEW["password"]).json()["access_token"]
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["email"] == "asha@example.com"


def test_register_cannot_choose_role(client):
    created = client.post("/api/v1/auth/register", json={**NEW, "role": "admin"})
    assert created.json()["user"]["role"] == "citizen"


def test_register_rejects_duplicate_and_short_password(client):
    client.post("/api/v1/auth/register", json=NEW)
    assert client.post("/api/v1/auth/register", json=NEW).status_code == 409
    weak = {**NEW, "email": "b@example.com", "password": "short"}
    assert client.post("/api/v1/auth/register", json=weak).status_code == 422


def test_wrong_password_and_unknown_email_look_the_same(client, citizen):
    wrong = login(client, citizen.email, "not-the-password")
    unknown = login(client, "nobody@example.com")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_repeated_failures_are_blocked(client, citizen):
    for _ in range(5):
        assert login(client, citizen.email, "bad").status_code == 401
    blocked = login(client, citizen.email)
    assert blocked.status_code == 429
    assert int(blocked.headers["retry-after"]) > 0


def test_logout_and_password_change_end_old_sessions(client, citizen):
    assert citizen.post("/auth/logout").status_code == 204
    assert citizen.get("/auth/me").status_code == 401
    token = login(client, citizen.email).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    body = {"current_password": PASSWORD, "new_password": "another-long-password"}
    changed = client.post("/api/v1/auth/password", json=body, headers=headers)
    assert changed.status_code == 200
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    assert login(client, citizen.email).status_code == 401


@pytest.mark.parametrize("key,alg", [("wrong-key-" + "x" * 32, "HS256"), (None, "none")])
def test_forged_tokens_are_rejected(client, admin, key, alg):
    token = jwt.encode({"sub": str(admin.id), "ver": 0, "exp": 9999999999}, key, algorithm=alg)
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_expired_token_is_rejected(client, admin):
    token = jwt.encode({"sub": str(admin.id), "ver": 0, "exp": 1}, settings.jwt_secret, "HS256")
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_failed_login_is_audited_without_the_email(client, db, citizen):
    login(client, citizen.email, "bad")
    entry = db.query(AuditLog).filter_by(action="auth.login_failed").one()
    assert entry.entity == f"user:{citizen.id}" and entry.detail == {}


def test_preferences(citizen):
    changed = citizen.patch("/auth/me/preferences", json={"default_anonymous": False}).json()
    assert changed["default_anonymous"] is False and changed["email_notifications"] is True
    assert citizen.get("/auth/me").json()["default_anonymous"] is False


def test_phone_is_optional_but_checked(client):
    body = {**NEW, "phone": ""}
    assert client.post("/api/v1/auth/register", json=body).status_code == 201
    bad = {**NEW, "email": "c@example.com", "phone": "call me"}
    assert client.post("/api/v1/auth/register", json=bad).status_code == 422


def test_errors_have_a_code(client):
    assert client.get("/api/v1/auth/me").json() == {
        "detail": "Please sign in to continue.", "code": "UNAUTHORIZED",
    }
