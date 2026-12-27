import pytest
from conftest import DETAILS, assign, local, resolve, set_status, submit

from app.config import settings
from app.models import AuditLog

SECRETS = (DETAILS["title"], DETAILS["description"], "Shop Lane", "Potheri", "Blue gate", "12.8234", "80.0456")


def finish(admin, complaint):
    assign(admin, complaint)
    set_status(admin, complaint, "in_progress")
    assert resolve(admin, complaint, data={"note": "Filled near Shop Lane"}).status_code == 200


def test_public_sees_nothing_that_identifies_the_reporter(client, person, citizen, admin, complaint):
    citizen.post(f"/complaints/{complaint}/notes", json={"message": "My house is Shop Lane 12"})
    finish(admin, complaint)
    other = person("other@example.com")
    for response in (
        client.get(f"/api/v1/complaints/{complaint}"),
        other.get(f"/complaints/{complaint}"),
        admin.get(f"/complaints/{complaint}"),
        client.get("/api/v1/issues/map"),
    ):
        assert response.status_code == 200
        for secret in (*SECRETS, citizen.email, "media/", "usr_"):
            assert secret not in response.text, secret
    public = client.get(f"/api/v1/complaints/{complaint}").json()
    assert public["is_owner"] is False and public["status"] == "resolved"
    assert public["location"]["latitude"] == 12.823
    assert "CITIZEN_NOTE" not in [e["action"] for e in public["timeline"]]


def test_public_search_and_box_do_not_reveal_hidden_values(client, complaint):
    def found(**params):
        return len(client.get("/api/v1/issues/map", params=params).json()["items"])

    assert found(search="Shop Lane") == found(search="main street") == 0
    assert found(search="pothole") == found(search="cfx-") == 1
    # The exact latitude is 12.823456; a box around only that value must not match.
    assert found(south=12.8234, north=12.8235) == 0
    assert found(south=12.82, north=12.83) == 1


def test_public_details_setting(client, citizen, complaint, monkeypatch):
    monkeypatch.setattr(settings, "public_details", True)
    item = client.get("/api/v1/issues/map").json()["items"][0]
    assert item["title"] == DETAILS["title"] and item["latitude"] == 12.823
    assert client.get(local(item["thumbnail_url"])).status_code == 200
    detail = client.get(f"/api/v1/complaints/{complaint}")
    assert detail.json()["location"]["landmark"] is None and citizen.email not in detail.text


def test_anonymous_choice(client, person):
    named = person("meera@example.com")
    submit(named, photos=0, is_anonymous=False)
    submit(named, photos=0, is_anonymous=True)
    names = [i["reporter_display"] for i in client.get("/api/v1/issues/map").json()["items"]]
    assert names == ["Anonymous Citizen", "Meera"]


def test_mine_only_map(client, person, citizen, complaint):
    assert client.get("/api/v1/issues/map", params={"mine_only": True}).status_code == 401
    mine = citizen.get("/issues/map", params={"mine_only": True}).json()["items"]
    assert mine[0]["title"] == DETAILS["title"] and mine[0]["latitude"] == 12.823456
    other = person("other@example.com")
    assert other.get("/issues/map", params={"mine_only": True}).json()["items"] == []


def test_only_the_owner_can_change_a_complaint(person, complaint):
    other = person("other@example.com")
    url = f"/complaints/{complaint}"
    assert other.patch(url, json={"title": "Changed title"}).status_code == 404
    assert other.delete(url).status_code == 404
    assert other.post(f"{url}/notes", json={"message": "hello"}).status_code == 404


def test_officials_see_only_their_department(admin, roads, sanitation, complaint):
    url = f"/admin/complaints/{complaint}"
    assert roads.get(url).status_code == 404
    assign(admin, complaint)
    assert roads.get(url).status_code == 200
    assert sanitation.get(url).status_code == 404
    assert set_status(sanitation, complaint, "in_progress").status_code == 404
    assert set_status(roads, complaint, "rejected", "Not ours").status_code == 403
    totals = [p.get("/admin/complaints").json()["total"] for p in (sanitation, roads, admin)]
    assert totals == [0, 1, 1]
    assert sanitation.get("/admin/stats").json()["total"] == 0


ADMIN_ONLY = [
    ("GET", "/admin/users"), ("POST", "/admin/users"), ("PATCH", "/admin/users/1"),
    ("GET", "/admin/insights"), ("GET", "/admin/export.csv"),
    ("GET", "/admin/audit-logs"), ("GET", "/admin/audit-logs/verify"),
    ("POST", "/admin/departments"), ("PUT", "/admin/routes/pothole"),
    ("POST", "/admin/escalations/run"), ("GET", "/admin/complaints/X/reporter"),
    ("PATCH", "/admin/complaints/X"), ("PATCH", "/admin/complaints/X/assign"),
    ("POST", "/admin/complaints/X/reopen"),
]
STAFF_ONLY = [
    ("GET", "/admin/stats"), ("GET", "/admin/departments"), ("GET", "/admin/routes"),
    ("GET", "/admin/complaints"), ("GET", "/admin/complaints/X"),
    ("PATCH", "/admin/complaints/X/status"), ("POST", "/admin/complaints/X/resolution-proof"),
]
CITIZEN_ONLY = [
    ("POST", "/uploads/images"), ("POST", "/ai/analyze"), ("POST", "/complaints"),
    ("GET", "/complaints/mine"), ("PATCH", "/complaints/X"), ("DELETE", "/complaints/X"),
    ("POST", "/complaints/X/notes"),
]


@pytest.mark.parametrize("method,path", ADMIN_ONLY + STAFF_ONLY + CITIZEN_ONLY)
def test_role_limits(client, citizen, roads, admin, method, path):
    assert client.request(method, f"/api/v1{path}").status_code == 401
    if (method, path) in CITIZEN_ONLY:
        assert admin.request(method, path).status_code == 403
    else:
        assert citizen.request(method, path).status_code == 403
    if (method, path) not in STAFF_ONLY:
        assert roads.request(method, path).status_code == 403


def test_reporter_is_shown_only_on_request_and_audited(db, citizen, admin, complaint):
    url = f"/admin/complaints/{complaint}"
    assert citizen.email not in admin.get(url).text + admin.get("/admin/complaints").text
    assert admin.get(f"{url}/reporter").json()["email"] == citizen.email
    entry = db.query(AuditLog).filter_by(action="complaint.reporter_viewed").one()
    assert entry.actor_id == admin.id


@pytest.mark.parametrize("origin", ["http://localhost:5173", "http://127.0.0.1:5173"])
def test_security_headers_and_cors(client, origin):
    ok = client.get("/api/v1/health", headers={"Origin": origin})
    assert ok.headers["x-content-type-options"] == "nosniff"
    assert ok.headers["cache-control"] == "no-store"
    assert ok.headers["access-control-allow-origin"] == origin
    bad = client.get("/api/v1/health", headers={"Origin": "http://evil.example"})
    assert "access-control-allow-origin" not in bad.headers
