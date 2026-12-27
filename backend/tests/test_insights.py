import csv
import io
from datetime import timedelta

from conftest import assign, resolve, set_status, submit
from sqlalchemy import select

from app import ai
from app.models import Complaint
from app.workflow import escalate_overdue


def insights(admin):
    return admin.get("/admin/insights").json()


def test_empty_database(admin):
    data = insights(admin)
    assert data["models"] == [] and data["median_hours_to_resolve"] is None
    assert data["total"] == 0


def test_agreement_counts_only_checked_automatic_answers(citizen, admin, departments):
    text = {"title": "Pothole on the road", "description": "There is a pothole on the road here."}
    kept, changed, chosen, waiting, spam = (
        submit(citizen, **text, **extra).json()["id"]
        for extra in ({}, {}, {"category": "garbage", "auto_detect_category": False}, {}, {})
    )
    admin.patch(f"/admin/complaints/{changed}", json={"category": "drainage", "severity": "critical"})
    for complaint in (kept, changed, chosen):
        assert assign(admin, complaint).status_code == 200
    set_status(admin, spam, "rejected", "Spam")
    data = insights(admin)
    (model,) = data["models"]
    assert model["model_version"] == ai.RULES_VERSION
    assert model["category"] == {"checked": 2, "kept": 1}
    assert model["severity"] == {"checked": 3, "kept": 2}
    assert data["category_changes"] == [
        {"suggested": "pothole", "corrected": "drainage", "count": 1}
    ]


def test_unsure_answers_are_compared_with_what_was_used(citizen, admin, departments, monkeypatch):
    unsure = ai.analyze_with_rules("Pothole", "Pothole here").model_copy(
        update={"category_confidence": 0.2}
    )
    monkeypatch.setattr(ai, "analyze", lambda *_: unsure)
    assign(admin, submit(citizen).json()["id"])
    assert insights(admin)["models"][0]["category"] == {"checked": 1, "kept": 1}


def test_times_and_deadlines(citizen, admin, departments, db):
    ids = [submit(citizen).json()["id"] for _ in range(2)]
    for complaint in ids:
        assign(admin, complaint)
        set_status(admin, complaint, "in_progress")
    late = db.scalar(select(Complaint).where(Complaint.public_id == ids[0]))
    late.created_at -= timedelta(hours=500)
    late.due_at -= timedelta(hours=500)
    late.next_escalation_at = late.due_at
    db.commit()
    escalate_overdue(db)
    for complaint in ids:
        assert resolve(admin, complaint).status_code == 200
    data = insights(admin)
    assert (data["resolved"], data["resolved_on_time"], data["escalated_ever"]) == (2, 1, 1)
    assert data["hours_to_resolve_90th"] == 500 and data["median_hours_to_resolve"] == 250


def test_export_leaves_out_everything_personal(citizen, admin, departments):
    made = submit(
        citizen, title="Secret title here", description="Private words about this pothole.",
        address="42 Hidden Lane", landmark="Near my house",
    ).json()
    assign(admin, made["id"])
    reply = admin.get("/admin/export.csv")
    (row,) = csv.DictReader(io.StringIO(reply.text))
    assert row["ai_category"] == "pothole" and row["category_chosen_by"] == "ai"
    assert row["description_words"] == "5" and row["photos"] == "1"
    for private in (
        "Secret", "Private", "Hidden", "my house", citizen.email, made["id"],
        made["reference_code"], str(made["location"]["latitude"]), str(made["location"]["longitude"]),
    ):
        assert private not in reply.text
    logged = admin.get("/admin/audit-logs", params={"action": "research.exported"}).json()
    assert logged["total"] == 1
