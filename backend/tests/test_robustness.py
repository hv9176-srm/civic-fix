from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import pytest
from conftest import assign, picture, resolve, set_status, submit, upload


def at_once(function, times=6):
    with ThreadPoolExecutor(times) as pool:
        return Counter(r.status_code for r in pool.map(lambda _: function(), range(times)))


def test_simultaneous_clicks_count_once(admin, complaint):
    assert at_once(lambda: assign(admin, complaint)) == {200: 1, 409: 5}
    assert at_once(lambda: set_status(admin, complaint, "in_progress")) == {200: 1, 409: 5}
    assert at_once(lambda: resolve(admin, complaint)) == {200: 1, 409: 5}


def test_a_photo_cannot_be_used_twice_at_once(citizen):
    ids = [upload(citizen, picture()).json()["images"][0]["id"]]
    assert at_once(lambda: submit(citizen, photos=0, image_ids=ids)) == {201: 1, 400: 5}


@pytest.mark.parametrize("escape", [r"\u0000", r"\ud800"])
def test_unstorable_characters_do_not_crash(client, citizen, escape):
    body = '{"title":"Pothole %s here","description":"There is a pothole here.",' % escape
    body += '"latitude":1,"longitude":1,"address":"Main road"}'
    response = citizen.client.post(
        "/api/v1/complaints", content=body,
        headers={**citizen.headers, "Content-Type": "application/json"},
    )
    assert response.status_code < 500
    assert client.get("/api/v1/issues/map", params={"search": "\x00"}).status_code < 500
