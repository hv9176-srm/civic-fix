import io
import re
from datetime import timedelta

import pytest
from conftest import local, picture, submit, upload
from PIL import Image
from sqlalchemy import update

from app import workflow
from app.config import settings
from app.models import ComplaintImage, utcnow


def files():
    return set(settings.upload_dir.glob("*")) if settings.upload_dir.exists() else set()


def test_location_metadata_is_removed(client, citizen):
    exif = Image.Exif()
    exif[0x010E] = "secret-marker"
    exif.get_ifd(0x8825)[1] = "N"
    image = upload(citizen, picture(exif=exif)).json()["images"][0]
    response = client.get(local(image["url"]))
    assert response.status_code == 200 and response.headers["content-type"] == "image/jpeg"
    assert b"secret-marker" not in response.content
    assert not Image.open(io.BytesIO(response.content)).getexif()


def test_photo_links_cannot_be_forged_or_reused_later(client, citizen, monkeypatch):
    url = local(upload(citizen, picture()).json()["images"][0]["url"])
    assert client.get(url.split("?")[0]).status_code == 422
    assert client.get(url[:-1] + ("0" if url[-1] != "0" else "1")).status_code == 404
    later = re.sub(r"expires=(\d+)", lambda m: f"expires={int(m[1]) + 3600}", url)
    assert client.get(later).status_code == 404
    monkeypatch.setattr("app.images.time.time", lambda: 9_999_999_999)
    assert client.get(url).status_code == 404


def test_non_images_are_rejected_and_nothing_is_saved(citizen, db):
    before = files()
    for data in (b"<script>alert(1)</script>", b"\xff\xd8\xff\xe0 not a jpeg", picture("GIF")):
        assert upload(citizen, picture(), data).status_code == 415
    assert files() == before and db.query(ComplaintImage).count() == 0


def test_limits(citizen, monkeypatch):
    assert upload(citizen, *[picture()] * 5).status_code == 400
    assert upload(citizen, b"x" * (settings.max_image_bytes + 1)).status_code == 413
    monkeypatch.setattr(settings, "max_image_pixels", 100)
    assert upload(citizen, picture()).status_code == 413


def test_oversized_request_is_refused(client, citizen, monkeypatch):
    monkeypatch.setattr(settings, "max_request_bytes", 1000)
    assert upload(citizen, b"x" * 2000).status_code == 413
    chunked = client.post(
        "/api/v1/auth/register",
        content=iter([b"x" * 600, b"x" * 600]),
        headers={"content-type": "application/json"},
    )
    assert chunked.status_code == 413


def test_png_and_webp_are_accepted(citizen):
    assert upload(citizen, picture("PNG"), picture("WEBP")).status_code == 201


def test_photos_can_only_be_used_once_and_by_their_owner(person, citizen):
    ids = [upload(citizen, picture()).json()["images"][0]["id"]]
    other = person("other@example.com")
    assert submit(other, photos=0, image_ids=ids).status_code == 400
    assert submit(citizen, photos=0, image_ids=ids).status_code == 201
    assert submit(citizen, photos=0, image_ids=ids).status_code == 400


def test_abandoned_uploads_are_cleaned_up(citizen, db, complaint):
    kept = files()
    upload(citizen, picture())
    assert workflow.delete_abandoned_uploads(db) == 0
    db.execute(update(ComplaintImage).values(created_at=utcnow() - timedelta(days=2)))
    db.commit()
    assert workflow.delete_abandoned_uploads(db) == 1
    assert files() == kept


def test_failed_resolution_removes_its_files(admin, complaint, monkeypatch):
    from conftest import assign, resolve, set_status

    assign(admin, complaint)
    set_status(admin, complaint, "in_progress")
    before = files()

    def boom(*_args, **_kwargs):
        raise RuntimeError("boom")

    monkeypatch.setattr(workflow, "add_event", boom)
    with pytest.raises(RuntimeError):
        resolve(admin, complaint)
    assert files() == before
