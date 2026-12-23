from conftest import assign, proof, resolve, set_status, submit


def test_full_workflow(citizen, admin, roads, complaint):
    assert set_status(admin, complaint, "under_review").json()["status"] == "under_review"
    assert assign(admin, complaint).json()["department"]["id"] == "roads"
    assert set_status(roads, complaint, "in_progress", "Crew sent.").status_code == 200
    assert resolve(roads, complaint).json()["status"] == "resolved"
    seen = citizen.get(f"/complaints/{complaint}").json()
    assert [e["action"] for e in seen["timeline"]] == [
        "COMPLAINT_SUBMITTED", "AI_ANALYZED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED",
    ]
    assert seen["timeline"][4]["detail"] == "Crew sent."


def test_invalid_steps_are_refused(admin, complaint):
    assert set_status(admin, complaint, "in_progress").status_code == 409
    assert resolve(admin, complaint).status_code == 409
    assert admin.post(f"/admin/complaints/{complaint}/reopen", json={"note": "again"}).status_code == 409
    assert assign(admin, complaint, "nowhere").status_code == 400
    assert assign(admin, complaint).status_code == 200
    assert assign(admin, complaint).status_code == 409
    assert set_status(admin, complaint, "under_review").status_code == 409


def test_resolving_needs_both_photos(admin, complaint):
    assign(admin, complaint)
    set_status(admin, complaint, "in_progress")
    url = f"/admin/complaints/{complaint}"
    only_after = {"after": proof()["after"]}
    assert admin.post(f"{url}/resolution-proof", files=only_after).status_code == 422
    assert admin.get(url).json()["status"] == "in_progress"


def test_reject_and_reopen(client, citizen, admin, complaint):
    assert set_status(admin, complaint, "rejected").status_code == 400
    set_status(admin, complaint, "rejected", "Not a civic issue")
    seen = citizen.get(f"/complaints/{complaint}").json()
    assert seen["status"] == "rejected" and seen["timeline"][-1]["detail"] == "Not a civic issue"
    assert client.get(f"/api/v1/complaints/{complaint}").status_code == 404
    assert client.get("/api/v1/issues/map").json()["items"] == []
    body = {"note": "Rejected by mistake"}
    reopened = admin.post(f"/admin/complaints/{complaint}/reopen", json=body).json()
    assert reopened["status"] == "under_review"


def test_reopened_complaint_hides_old_proof(citizen, admin, complaint):
    assign(admin, complaint)
    set_status(admin, complaint, "in_progress")
    resolve(admin, complaint)
    admin.post(f"/admin/complaints/{complaint}/reopen", json={"note": "Broken again"})
    seen = citizen.get(f"/complaints/{complaint}").json()
    assert seen["status"] == "assigned" and seen["resolution_proof"] is None


def test_corrections_change_what_everyone_sees(citizen, admin, complaint):
    before = citizen.get(f"/complaints/{complaint}").json()
    body = {"severity": "critical", "category": "drainage", "priority_score": 95}
    after = admin.patch(f"/admin/complaints/{complaint}", json=body).json()
    analysis = after["ai_analysis"]
    assert after["category"] == "drainage" and analysis["detected_category"] == "pothole"
    assert (analysis["severity"], analysis["priority_score"]) == ("critical", 95)
    assert analysis["priority_breakdown"] is None
    assert analysis["recommended_department_id"] == "drainage"
    assert after["sla_deadline"] < before["sla_deadline"]


def test_filters_and_paging(citizen, admin, complaint):
    submit(citizen, photos=0, title="Garbage 100% full", description="The garbage bin is full.")

    def total(**params):
        return admin.get("/admin/complaints", params=params).json()["total"]

    assert total(category="garbage") == total(search="%") == 1
    assert total(unassigned=True) == total(open_only=True) == 2
    assert total(department_id="roads") == 0
    page = admin.get("/admin/complaints", params={"page_size": 1}).json()
    assert page["total"] == 2 and len(page["items"]) == 1
