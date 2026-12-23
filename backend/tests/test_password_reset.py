import re
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from conftest import PASSWORD
from sqlalchemy import select, update

from app import mail
from app.config import settings
from app.models import AuditLog, PasswordReset, utcnow

NEW = "a-brand-new-password"


@pytest.fixture(autouse=True)
def empty_outbox():
    for path in settings.outbox_dir.glob("*"):
        path.unlink()


def forgot(client, email):
    return client.post("/api/v1/auth/forgot-password", json={"email": email})


def reset(client, token, password=NEW):
    body = {"token": token, "new_password": password}
    return client.post("/api/v1/auth/reset-password", json=body)


def login(client, email, password):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def emails():
    return [path.read_text(encoding="utf-8") for path in settings.outbox_dir.glob("*.txt")]


def link():
    (email,) = emails()
    return re.search(r"(http://\S+)/reset-password#(\S+)", email).groups()


def test_reset_changes_password_once_and_ends_sessions(client, citizen):
    assert forgot(client, " Citizen@Example.com ").status_code == 202
    site, token = link()
    assert site == "http://localhost:5173"
    assert reset(client, token, "short").status_code == 422
    assert reset(client, token).status_code == 204
    assert citizen.get("/auth/me").status_code == 401
    assert login(client, citizen.email, PASSWORD).status_code == 401
    assert login(client, citizen.email, NEW).status_code == 200
    assert reset(client, token).status_code == 400


def test_staff_link_opens_the_dashboard(client, admin):
    forgot(client, admin.email)
    assert link()[0] == "http://localhost:5174"


def test_reply_does_not_reveal_accounts(client, citizen, db):
    known, unknown = forgot(client, citizen.email), forgot(client, "nobody@example.com")
    assert (known.status_code, known.json()) == (unknown.status_code, unknown.json())
    assert len(emails()) == 1


def test_disabled_account_gets_no_link(client, citizen, admin):
    admin.patch(f"/admin/users/{citizen.id}", json={"is_active": False})
    forgot(client, citizen.email)
    assert emails() == []


def test_expired_and_made_up_links_fail(client, citizen, db):
    forgot(client, citizen.email)
    token = link()[1]
    db.execute(update(PasswordReset).values(expires_at=utcnow() - timedelta(minutes=1)))
    db.commit()
    assert reset(client, token).status_code == reset(client, "made-up").status_code == 400
    assert login(client, citizen.email, PASSWORD).status_code == 200


def test_new_link_replaces_the_old_one_and_only_a_hash_is_stored(client, citizen, db):
    forgot(client, citizen.email)
    old = link()[1]
    assert db.scalar(select(PasswordReset.token_hash)) != old
    forgot(client, citizen.email)
    assert reset(client, old).status_code == 400


def test_link_works_once_even_at_the_same_moment(client, citizen):
    forgot(client, citizen.email)
    token = link()[1]
    with ThreadPoolExecutor(5) as pool:
        codes = list(pool.map(lambda _: reset(client, token).status_code, range(5)))
    assert sorted(codes) == [204, 400, 400, 400, 400]


def test_requests_are_limited(client):
    codes = [forgot(client, "someone@example.com").status_code for _ in range(4)]
    assert codes == [202, 202, 202, 429]


def test_audit_never_contains_the_token(client, citizen, db):
    forgot(client, citizen.email)
    token = link()[1]
    reset(client, token)
    entries = db.scalars(select(AuditLog)).all()
    assert [e.action for e in entries] == ["auth.reset_requested", "auth.password_reset"]
    assert all(token not in str(e.detail) for e in entries)


def test_real_mail_server_uses_encryption_and_failures_stay_hidden(client, citizen, monkeypatch):
    steps = []

    class FakeSMTP:
        def __init__(self, host, port, timeout):
            steps.append((host, port))

        def __enter__(self):
            return self

        def __exit__(self, *_):
            pass

        def starttls(self, context):
            steps.append("tls")

        def login(self, user, password):
            steps.append(user)

        def send_message(self, message):
            steps.append(message["To"])
            raise OSError("mail server down")

    monkeypatch.setattr(mail.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_user", "sender@example.com")
    assert forgot(client, citizen.email).status_code == 202
    assert steps == [("smtp.example.com", 587), "tls", "sender@example.com", citizen.email]
    assert emails() == []
