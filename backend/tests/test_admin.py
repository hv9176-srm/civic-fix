from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from conftest import assign, set_status, submit
from sqlalchemy import delete, func, select, update

from app import audit
from app.db import SessionLocal
from app.models import AuditLog, Complaint, utcnow
from app.workflow import escalate_overdue

OFFICIAL = {"full_name": "Ravi", "email": "ravi@example.com", "password": "a-long-password", "role": "official"}


def test_manage_users(admin, roads):
    assert admin.post("/admin/users", json=OFFICIAL).status_code == 400
    body = {**OFFICIAL, "department_id": "sanitation"}
    created = admin.post("/admin/users", json=body)
    assert created.status_code == 201
    assert created.json()["department"]["id"] == "sanitation"
    assert admin.post("/admin/users", json=body).status_code == 409

    assert admin.patch(f"/admin/users/{roads.id}", json={"is_active": False}).status_code == 200
    assert roads.get("/auth/me").status_code == 401
    demoted = admin.patch(f"/admin/users/{created.json()['id']}", json={"role": "citizen"}).json()
    assert demoted["role"] == "citizen" and demoted["department"] is None


def test_admin_cannot_lock_themselves_out(admin):
    assert admin.patch(f"/admin/users/{admin.id}", json={"is_active": False}).status_code == 409


def test_departments_and_routing(admin, complaint):
    created = admin.post("/admin/departments", json={"name": "Bridges"}).json()
    assert admin.post("/admin/departments", json={"name": "Bridges"}).status_code == 409
    admin.request("PUT", "/admin/routes/pothole", json={"department_id": created["id"]})
    seen = admin.get(f"/admin/complaints/{complaint}").json()
    assert seen["ai_analysis"]["recommended_department_id"] == created["id"] == "bridges"


def make_overdue(db, hours):
    late = utcnow() - timedelta(hours=hours)
    db.execute(update(Complaint).values(due_at=late, next_escalation_at=late))
    db.commit()


def test_escalation_levels(db, citizen, admin, complaint):
    assert escalate_overdue(db) == 0
    make_overdue(db, 1)
    assert escalate_overdue(db) == 1
    assert escalate_overdue(db) == 0  # not repeated on the next run
    seen = citizen.get(f"/complaints/{complaint}").json()
    assert seen["is_escalated"] and seen["escalation_level"] == 1
    assert seen["timeline"][-1]["action"] == "ESCALATED"
    make_overdue(db, 1)
    escalate_overdue(db)
    assert admin.get("/admin/complaints", params={"status": "escalated"}).json()["items"][0]["escalation_level"] == 2
    make_overdue(db, 1)
    set_status(admin, complaint, "rejected", "Not valid")
    assert escalate_overdue(db) == 0


def test_long_overdue_goes_straight_to_level_two(db, citizen, complaint):
    make_overdue(db, 100)
    escalate_overdue(db)
    assert citizen.get(f"/complaints/{complaint}").json()["escalation_level"] == 2


def test_stats(admin, citizen, complaint):
    submit(citizen)
    assign(admin, complaint)
    stats = admin.get("/admin/stats").json()
    assert (stats["total"], stats["open"], stats["unassigned"]) == (2, 2, 1)
    assert stats["by_status"] == {"submitted": 1, "assigned": 1}
    assert stats["by_department"] == {"Roads & Infrastructure Dept.": 1}


def test_audit_list_and_verify(admin, complaint):
    reference = admin.get(f"/admin/complaints/{complaint}").json()["reference_code"]
    admin.patch(f"/admin/complaints/{complaint}", json={"priority_score": 99})
    page = admin.get("/admin/audit-logs", params={"entity": reference}).json()
    assert [i["action"] for i in page["items"]] == ["complaint.corrected", "complaint.submitted"]
    assert page["items"][0]["detail"] == {"priority_score": [50, 99]}
    assert admin.get("/admin/audit-logs/verify").json()["valid"] is True


def test_editing_the_audit_table_is_detected(db, admin, complaint):
    admin.patch(f"/admin/complaints/{complaint}", json={"priority_score": 99})
    first = db.scalar(select(func.min(AuditLog.id)))
    db.execute(update(AuditLog).where(AuditLog.id == first).values(action="nothing.here"))
    db.commit()
    assert admin.get("/admin/audit-logs/verify").json() == {"valid": False, "entries": 2, "first_bad_id": first}


def test_deleting_the_newest_audit_entry_is_detected(db, admin, complaint):
    admin.patch(f"/admin/complaints/{complaint}", json={"priority_score": 99})
    db.execute(delete(AuditLog).where(AuditLog.id == db.scalar(select(func.max(AuditLog.id)))))
    db.commit()
    assert admin.get("/admin/audit-logs/verify").json()["valid"] is False


def test_audit_chain_survives_parallel_writes(db):
    def write(n):
        with SessionLocal() as session:
            audit.record(session, "test.write", f"item:{n}", number=n)
            session.commit()

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(write, range(40)))
    assert audit.verify(db) == {"valid": True, "entries": 40, "first_bad_id": None}
