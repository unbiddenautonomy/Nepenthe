"""The site's store, played by a small Cloudflare of our own."""
import base64
import json
from datetime import date
from json import dumps

import pytest
import requests

from job import daily, store
from job.archive import Archive
from job.sources import Refused


class Cloudflare:
    """Answers as the API does. `broken` is what it answers instead, a status at a time."""

    def __init__(self, titles=("another", store.NAME)):
        self.headers, self.titles, self.kept, self.asked, self.broken, self.lost = {}, titles, {}, [], [], set()

    def request(self, method, address, timeout, params=None, json=None):
        path = address.split("/storage/kv/namespaces")[1]
        self.asked.append((method, path))
        answer = requests.Response()
        answer.status_code = self.broken.pop(0) if self.broken else 200
        if answer.status_code == 0:
            raise requests.ConnectionError(address)
        result = None
        if path == "":
            result = [{"id": f"id-{t}", "title": t} for t in self.titles][(params["page"] - 1) * 100:params["page"] * 100]
        elif path.endswith("/bulk"):
            lost, self.lost = self.lost, set()
            self.kept |= {p["key"]: base64.b64decode(p["value"]) for p in json if p["base64"] and p["key"] not in lost}
            result = {"successful_key_count": len(json) - len(lost), "unsuccessful_keys": sorted(lost)}
        else:
            name = requests.utils.unquote(path.split("/values/")[1])
            if name not in self.kept:
                answer.status_code = 404
            answer._content = self.kept.get(name, b"")
            return answer
        answer._content = dumps({"success": True, "result": result}).encode()
        return answer


@pytest.fixture
def world(tmp_path):
    archive, site, made = Archive(tmp_path / "archive"), tmp_path / "site", []
    archive.save_run(date(2026, 12, 28), {"v": 1})
    (site / "city").mkdir(parents=True)
    (site / "today.json").write_text('{"run": "2026-12-28"}')
    (site / "city" / "delhi.bin").write_bytes(b"\x1f\x8b\x00")

    def make(day, folder, whole=True):
        made.append(day)
        if whole:
            (folder / "forecast.json").write_text(json.dumps({"run": str(day)}))
        return whole
    return archive, site, make, made


def test_every_file_goes_in_and_the_one_that_decides_goes_last(world):
    archive, site, make, made = world
    far = Cloudflare()
    assert store.fill(store.Store("account", "key", far, 0), archive, site, make) == "Put 3 files into the site's store"
    assert far.kept == {"city/delhi.bin": b"\x1f\x8b\x00", "forecast.json": b'{"run": "2026-12-28"}', "today.json": b'{"run": "2026-12-28"}'}
    assert list(far.kept)[-1] == "today.json" and far.asked[-1] == far.asked[-2] == ("PUT", f"/id-{store.NAME}/bulk")
    assert far.headers["Authorization"] == "Bearer key" and "@" not in far.headers["User-Agent"]
    # The whole forecast of a run is read once, however often the job runs that day.
    (site / "forecast.json").unlink()
    store.fill(store.Store("account", "key", far, 0), archive, site, make)
    assert made == [date(2026, 12, 28)] and "forecast.json" in far.kept


def test_an_empty_store_waits_for_the_whole_forecast_and_a_filled_one_does_not(world):
    archive, site, make, made = world
    not_out, far = (lambda day, folder: make(day, folder, whole=False)), Cloudflare()
    assert "stays empty" in store.fill(store.Store("account", "key", far, 0), archive, site, not_out) and far.kept == {}
    far.kept["forecast.json"] = b'{"run": "2026-12-27"}'
    assert "Put 2 files" in store.fill(store.Store("account", "key", far, 0), archive, site, not_out)
    assert far.kept["forecast.json"] == b'{"run": "2026-12-27"}' and far.kept["today.json"] == b'{"run": "2026-12-28"}'


def test_before_the_first_run_is_saved_the_store_stays_empty(world, tmp_path):
    _, site, make, made = world
    far = Cloudflare()
    assert "stays empty" in store.fill(store.Store("account", "key", far, 0), Archive(tmp_path / "new"), site, make)
    assert far.kept == {} and made == []


def test_with_no_secrets_or_no_store_nothing_is_sent(world, monkeypatch):
    archive, site, make, made = world
    for name in ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"):
        monkeypatch.delenv(name, raising=False)
    assert store.from_environment() is None
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "account")
    assert store.from_environment() is None
    far = Cloudflare(titles=[f"other-{n}" for n in range(100)])
    assert "no store yet" in store.fill(store.Store("account", "key", far, 0), archive, site, make)
    assert far.kept == {} and made == [] and [m for m, _ in far.asked] == ["GET", "GET"]


def test_a_refusal_is_tried_again_and_never_tells_the_account(world):
    archive, site, make, made = world
    far = Cloudflare()
    far.broken, far.lost = [0, 503, 200], {"city/delhi.bin"}
    store.fill(store.Store("account", "key", far, 0), archive, site, make)
    assert len(far.kept) == 3
    far.broken = [0, 0, 0]
    log = daily.Log()
    daily.part(log, "Filling the site's store", lambda: store.fill(store.Store("account", "key", far, 0), archive, site, make))
    assert log.faults == ["Filling the site's store broke. Refused: Cloudflare did not take the job's request. The last answer was ConnectionError"]
    far.broken = [403]
    with pytest.raises(Refused, match="403"):
        store.Store("account", "key", far, 0).open()
