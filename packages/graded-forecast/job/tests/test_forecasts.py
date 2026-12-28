"""Forecasts: ten real messages, one for each trap about grids, units, folders and spans of hours, and what happens when a host refuses.

Each message is ECMWF's own, with everything outside South Asia set to one value so that it is small. The expected numbers
were taken from the whole message by measuring the distance to every point of its grid, and not with the code under test.
"""
import json
from datetime import date
from pathlib import Path

import eccodes
import pytest

from job import grib, sources
from job.places import PLACES

SAVED = Path(__file__).parent / "saved"
MESSAGES = json.loads((SAVED / "messages.json").read_text())
TO_OURS = {"K": lambda v: v - 273.15, "m": lambda v: v * 1000, "kg m**-2": lambda v: v, "%": lambda v: v / 100, "m s**-1": lambda v: v, "(0 - 1)": lambda v: v}


@pytest.mark.parametrize("name", MESSAGES)
def test_a_saved_message_gives_the_nearest_points_value(name):
    m = MESSAGES[name]
    got = grib.decode((SAVED / f"{name}.grib2").read_bytes(), m["param"], m["step"], m["day"])
    assert (got.units, got.version, len(got.values)) == (m["units"], m["version"], len(PLACES))
    assert got.values == pytest.approx([TO_OURS[m["units"]](v) for v in m["raw"]], abs=0.01)


BOX = (38.0, 66.0, 0.5, 67, 67)


@pytest.mark.parametrize("name", [n for n in MESSAGES if n != "ai-gaussian-grid"])
def test_the_map_takes_its_points_from_wherever_the_file_has_them(name):
    m = MESSAGES[name]
    with grib.opened((SAVED / f"{name}.grib2").read_bytes(), m["param"], m["step"], m["day"]) as handle:
        values, at = grib.everywhere(handle), grib.points(handle, *BOX)
        assert values[grib.nearest(handle)] == pytest.approx([TO_OURS[m["units"]](v) for v in m["raw"]], abs=0.01)
        for row, column in ((0, 0), (12, 30), (66, 66), (40, 7)):
            there = eccodes.codes_grib_find_nearest(handle, 38 - row / 2, 66 + column / 2)[0]
            assert at[row, column] == there.index and there.distance < 0.01


def test_a_map_on_another_grid_is_refused():
    m = MESSAGES["ai-gaussian-grid"]
    with grib.opened((SAVED / "ai-gaussian-grid.grib2").read_bytes(), m["param"], m["step"], m["day"]) as handle, pytest.raises(grib.WrongMessage):
        grib.points(handle, *BOX)


def test_an_unknown_unit_stops_the_job(monkeypatch):
    m = MESSAGES["ai-rain-in-metres"]
    monkeypatch.delitem(grib.UNITS, ("tp", "m"))
    with pytest.raises(grib.UnknownUnit):
        grib.decode((SAVED / "ai-rain-in-metres.grib2").read_bytes(), "tp", m["step"], m["day"])


def test_a_message_for_another_step_or_day_is_refused():
    message = (SAVED / "physics-starts-at-180.grib2").read_bytes()
    for param, step, day in (("2t", "36", "20261220"), ("2t", "24", "20261221"), ("tp", "24", "20261220")):
        with pytest.raises(grib.WrongMessage):
            grib.decode(message, param, step, day)
    with pytest.raises(grib.WrongMessage):
        grib.decode((SAVED / "physics-gust-of-six-hours.grib2").read_bytes(), "10fg", "144", "20261227")


def test_the_folder_follows_the_ai_models_move_and_is_never_the_test_version():
    assert sources.folder("ai", date(2025, 2, 25)) == "aifs/0p25/oper"
    assert sources.folder("ai", date(2025, 2, 26)) == "aifs-single/0p25/oper"
    for m in MESSAGES.values():
        folder = m["file"].split("/", 2)[2].rsplit("/", 1)[0]
        model = "ensemble" if "enfo" in folder else "ai" if "aifs" in folder else "physics"
        assert folder == sources.folder(model, date.fromisoformat(m["day"]))


class Shelf:
    """A host with a few files in memory."""
    def __init__(self, name, files, refuses=False):
        self.name, self.files, self.refuses, self.at_once = name, files, refuses, 2

    def get(self, path, start=None, length=None):
        if self.refuses:
            raise sources.Refused(f"{self.name} is shut")
        body = self.files.get(path)
        return body if body is None or start is None else body[start:start + length]


def analysis(day=date(2026, 12, 27), body=b"GRIB"):
    name = sources.file_name("analysis_am", day, "0")
    row = {"param": "2t", "levtype": "sfc", "step": "0", "_offset": 3, "_length": len(body)}
    return {name + ".index": json.dumps(row).encode(), name + ".grib2": b"xyz" + body}


def test_the_second_host_is_asked_when_the_first_refuses_or_lacks_the_run():
    day = date(2026, 12, 27)
    for first in (Shelf("google", {}, refuses=True), Shelf("google", {})):
        found, notes = sources.fetch([first, Shelf("amazon", analysis())], "analysis_am", day)
        assert (found.host, found.messages, len(notes)) == ("amazon", {("2t", "0"): b"GRIB"}, 1)
    assert sources.fetch([Shelf("google", {}), Shelf("amazon", {}, refuses=True)], "analysis_am", day)[0] is None


def test_a_field_that_no_index_lists_is_missing_and_not_guessed():
    files = analysis()
    files[next(iter(files))] = b""
    found, _ = sources.fetch([Shelf("google", files)], "analysis_am", date(2026, 12, 27))
    assert (found.messages, found.missing) == ({}, [("2t", "0")])


def test_a_broken_index_sends_the_job_to_the_next_host():
    broken = {name: b"<html>Try later</html>" if name.endswith(".index") else body for name, body in analysis().items()}
    found, notes = sources.fetch([Shelf("google", broken), Shelf("amazon", analysis())], "analysis_am", date(2026, 12, 27))
    assert found.host == "amazon" and "broken index" in notes[0]


def test_bytes_that_are_not_a_grib_message_are_refused():
    whole = (SAVED / "physics-starts-at-180.grib2").read_bytes()
    for bytes_ in (b"<html>Try later</html>", whole[:500]):
        with pytest.raises(grib.WrongMessage):
            grib.decode(bytes_, "2t", "24", "20261227")


class Answer:
    def __init__(self, status, content=b""):
        self.status_code, self.content = status, content


def test_a_host_waits_longer_after_each_refusal_and_tells_missing_from_refused(monkeypatch):
    waits = []
    monkeypatch.setattr(sources.time, "sleep", waits.append)
    monkeypatch.setattr(sources.random, "uniform", lambda a, b: 1)
    host = sources.Host("amazon", "https://example.invalid/", 1, tries=5, first_wait=1, longest_wait=3)
    answers = iter([Answer(503), Answer(206, b"short"), Answer(503), Answer(206, b"whole answer")])
    monkeypatch.setattr(host.session, "get", lambda *a, **k: next(answers))
    assert host.get("a", 0, 12) == b"whole answer"
    assert waits == [1, 1.6, pytest.approx(2.56)]
    monkeypatch.setattr(host.session, "get", lambda *a, **k: Answer(404))
    assert host.get("b") is None
    monkeypatch.setattr(host.session, "get", lambda *a, **k: Answer(503))
    with pytest.raises(sources.Refused):
        host.get("c")


def test_a_host_that_only_refuses_is_given_up_on(monkeypatch):
    monkeypatch.setattr(sources.time, "sleep", lambda s: None)
    host, calls = sources.Host("amazon", "https://example.invalid/", 1, tries=30, first_wait=1, longest_wait=5, patience=20), []
    monkeypatch.setattr(host.session, "get", lambda *a, **k: calls.append(1) or Answer(503))
    for _ in range(3):
        with pytest.raises(sources.Refused):
            host.get("a")
    assert len(calls) < 10


def test_the_time_lost_to_a_host_that_hangs_counts_too(monkeypatch):
    clock = [0.0]
    monkeypatch.setattr(sources.time, "sleep", lambda s: None)
    monkeypatch.setattr(sources.time, "monotonic", lambda: clock[0])
    host, calls = sources.Host("google", "https://example.invalid/", 8, tries=6, first_wait=1, longest_wait=16, patience=240), []

    def hang(*a, **k):
        calls.append(1)
        clock[0] += 60
        raise sources.requests.ReadTimeout()
    monkeypatch.setattr(host.session, "get", hang)
    for _ in range(3):
        with pytest.raises(sources.Refused):
            host.get("a")
    assert len(calls) == 4
