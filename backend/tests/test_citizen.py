import sys
import types
from datetime import datetime

import pytest
from conftest import DETAILS, assign, local, resolve, set_status, submit

from app import ai
from app.config import settings
from app.images import image_path
from app.models import AuditLog, ComplaintImage

# Every field named in docs/API_CONTRACT.md for a complaint.
CONTRACT = {
    "id", "reference_code", "title", "description", "category", "status", "is_anonymous",
    "reporter_display", "location", "images", "ai_analysis", "department", "sla_deadline",
    "is_escalated", "escalation_level", "escalation_reason", "resolution_proof", "timeline",
    "created_at", "updated_at",
}


def test_created_complaint_matches_the_contract(citizen):
    created = submit(citizen, photos=2).json()
    assert CONTRACT <= set(created)
    assert created["reference_code"] == f"CFX-{datetime.now().year}-1001"
    assert created["id"].startswith("cmp_") and created["is_owner"] is True
    assert created["status"] == "submitted" and created["department"] is None
    assert len(created["images"]) == 2
    assert set(created["location"]) == {"latitude", "longitude", "address", "landmark", "area_label"}
    analysis = created["ai_analysis"]
    assert analysis["detected_category"] == "pothole"
    assert analysis["recommended_department_id"] == "roads"
    assert analysis["priority_score"] == sum(analysis["priority_breakdown"].values())
    # Keyword rules must never claim to be a trained model.
    assert analysis["category_confidence"] is None and analysis["model_version"] == "keyword-rules-v1"
    assert [e["action"] for e in created["timeline"]] == ["COMPLAINT_SUBMITTED", "AI_ANALYZED"]
    assert created["timeline"][1]["actor_label"] == "CivicFix System"


def test_photos_are_optional(citizen):
    created = submit(citizen, photos=0)
    assert created.status_code == 201 and created.json()["images"] == []


@pytest.mark.parametrize("bad", [
    {"latitude": 91}, {"title": "     "}, {"category": "volcano"}, {"description": "short"},
])
def test_bad_input_is_refused(citizen, bad):
    assert submit(citizen, photos=0, **bad).status_code == 422


def test_manual_category(citizen):
    manual = {"auto_detect_category": False}
    assert submit(citizen, photos=0, **manual).status_code == 400
    assert submit(citizen, photos=0, category="garbage", **manual).json()["category"] == "garbage"


def test_my_complaints_filters_and_summary(citizen, admin, complaint):
    submit(citizen, photos=0, title="Garbage 100% full", description="The bin has an accident risk.")
    assign(admin, complaint)

    def titles(**params):
        return [i["title"] for i in citizen.get("/complaints/mine", params=params).json()["items"]]

    assert titles() == ["Garbage 100% full", DETAILS["title"]]
    assert titles(sort="priority_desc")[0] == "Garbage 100% full"
    assert titles(status="assigned") == titles(category="pothole") == [DETAILS["title"]]
    assert titles(search="%") == ["Garbage 100% full"]
    assert titles(status="escalated") == []
    page = citizen.get("/complaints/mine", params={"page": 2, "page_size": 1}).json()
    assert page["total"] == 2 and len(page["items"]) == 1
    assert page["summary"] == {
        "total": 2, "active": 2, "in_progress": 1, "resolved": 0, "escalated": 0,
    }


def test_edit_is_analysed_again_until_review_starts(citizen, admin, complaint):
    url = f"/complaints/{complaint}"
    edited = citizen.patch(url, json={"description": "A scooter accident happened at this pothole."})
    assert edited.json()["ai_analysis"]["severity"] == "critical"
    assert edited.json()["timeline"][2]["action"] == "COMPLAINT_UPDATED"
    same = citizen.patch(url, json={"title": DETAILS["title"]}).json()
    assert len(same["timeline"]) == len(edited.json()["timeline"])
    set_status(admin, complaint, "under_review")
    assert citizen.patch(url, json={"title": "Another title"}).status_code == 409
    assert citizen.delete(url).status_code == 409


def test_withdraw_removes_everything_but_the_audit_entry(citizen, db, complaint):
    reference = citizen.get(f"/complaints/{complaint}").json()["reference_code"]
    filename = db.query(ComplaintImage).one().filename
    assert citizen.delete(f"/complaints/{complaint}").status_code == 204
    assert citizen.get(f"/complaints/{complaint}").status_code == 404
    assert not image_path(filename).exists()
    assert db.query(AuditLog).filter_by(action="complaint.withdrawn").one().entity == reference
    assert submit(citizen).json()["reference_code"] != reference


def test_notes(citizen, complaint):
    updated = citizen.post(f"/complaints/{complaint}/notes", json={"message": " Still there. "}).json()
    assert updated["timeline"][-1]["action"] == "CITIZEN_NOTE"
    assert updated["timeline"][-1]["detail"] == "Still there."
    assert citizen.post(f"/complaints/{complaint}/notes", json={"message": "  "}).status_code == 422


def test_resolution_proof_is_shown_to_the_citizen(client, citizen, admin, roads, complaint):
    assign(admin, complaint)
    assert set_status(roads, complaint, "in_progress").status_code == 200
    assert resolve(roads, complaint, data={"note": "Filled."}).status_code == 200
    seen = citizen.get(f"/complaints/{complaint}").json()
    proof = seen["resolution_proof"]
    assert seen["status"] == "resolved" and proof["note"] == "Filled."
    assert proof["resolved_by_department"] == "Roads & Infrastructure Dept."
    for key in ("before_image_url", "after_image_url"):
        assert client.get(local(proof[key])).status_code == 200


def use_model(monkeypatch, function):
    monkeypatch.setitem(sys.modules, "fake_model", types.SimpleNamespace(analyze=function))
    monkeypatch.setattr(settings, "ai_analyzer", "fake_model:analyze")
    ai._load_model.cache_clear()


GOOD = {
    "detected_category": "garbage", "category_confidence": 0.9, "severity": "high",
    "severity_reason": "R", "priority_score": 88, "summary": "S", "model_version": "m1",
    "priority_breakdown": {"severity_score": 40, "safety_impact_score": 30, "urgency_score": 18},
}


def test_model_result_is_used(citizen, monkeypatch):
    calls = []
    use_model(monkeypatch, lambda **kwargs: calls.append(kwargs) or GOOD)
    created = submit(citizen).json()
    assert created["category"] == "garbage" and created["ai_analysis"]["priority_score"] == 88
    assert created["timeline"][1]["actor_label"] == "CivicFix AI"
    assert set(calls[0]) == {"title", "description", "category_hint", "image_paths"}
    assert len(calls[0]["image_paths"]) == 1
    chosen = submit(citizen, category="pothole", auto_detect_category=False).json()
    assert chosen["category"] == "pothole" and calls[1]["category_hint"] == "pothole"


def test_unsure_model_gives_other(citizen, monkeypatch):
    use_model(monkeypatch, lambda **_: {**GOOD, "category_confidence": 0.2})
    assert submit(citizen).json()["category"] == "other"


@pytest.mark.parametrize("broken", [lambda **_: 1 / 0, lambda **_: {**GOOD, "severity": "huge"}])
def test_broken_model_does_not_block_reports(citizen, monkeypatch, broken):
    use_model(monkeypatch, broken)
    created = submit(citizen)
    assert created.status_code == 201
    assert created.json()["ai_analysis"]["model_version"] == "keyword-rules-v1"


def test_ai_preview_saves_nothing(citizen):
    preview = citizen.post("/ai/analyze", json={
        "title": "", "description": "Garbage near the school", "category_hint": None,
        "image_urls": ["http://127.0.0.1:1/never-fetched"],
    })
    assert preview.status_code == 200 and preview.json()["recommended_department_id"] == "sanitation"
    assert citizen.get("/complaints/mine").json()["total"] == 0
