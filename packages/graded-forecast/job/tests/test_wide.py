"""The whole forecast: a made-up run of two days in which every value can be worked out by hand."""
import gzip
import json
from contextlib import contextmanager
from datetime import date

import numpy as np
import pytest

from job import grib, sources, wide
from job.places import PLACES

DAY = date(2026, 12, 27)
CITY = 7
ROW, COLUMN = 20, 30


def value(field: str, step: int, member: int, model: str) -> float:
    """In °C, hPa, metres a second, millimetres or a share. The AI model is a degree warmer."""
    return {"2t": 20 + step / 10 + (model == "ai") + member, "2d": 10.0, "10u": 3.0, "10v": -4.0, "tcc": 0.25, "msl": 1010.0,
            "tp": {0: 0, 3: 1, 6: 4, 9: 4, 12: 3.99, 15: 5, 18: 9}.get(step, 9), "10fg": 10.0, "10fg3": 12.0, "tpg1": step / 100, "tpg10": 0.05, "10fgg15": 0.0}[field]


class Shelf:
    """A host whose files are lists of fields, and whose messages say what they are."""
    at_once = 2

    def __init__(self, without=(), no_file=""):
        self.without, self.no_file, self.asked = without, no_file, []

    def rows(self, path: str) -> list[dict]:
        step = int(path.rsplit("/", 1)[1].split("-")[1][:-1])
        if "enfo-ef" in path:
            named = [("2t", str(step), m) for m in range(1, wide.MEMBERS + 1)]
        elif "enfo-ep" in path:
            named = [(f, f"{24 * d}-{24 * d + 24}", None) for f in wide.CHANCES for d in range(wide.DAYS)]
        else:
            named = [(f, str(step), None) for f in ("2t", "2d", "10u", "10v", "tcc", "msl", "tp")] + ([("10fg3" if step == 12 else "10fg", str(step), None)] if "aifs" not in path else [])
        rows = [{"param": f, "step": s, "levtype": "sfc", "_offset": n, "_length": 1} | ({"number": str(m)} if m else {}) for n, (f, s, m) in enumerate(named)]
        return [{"param": "2t", "step": str(step), "levtype": "pl", "_offset": 99, "_length": 1}] + [r for r in rows if (r["param"], step) not in self.without]

    def get(self, path, start=None, length=None):
        self.asked.append(path)
        if self.no_file and self.no_file in path:
            return None
        if path.endswith(".index"):
            return "\n".join(json.dumps(r) for r in self.rows(path)).encode()
        row = next(r for r in self.rows(path[:-6] + ".index") if r["_offset"] == start)
        return json.dumps([row["param"], int(row["step"].split("-")[-1]), int(row.get("number", 0)), "ai" if "aifs" in path else "physics"]).encode()


@pytest.fixture(autouse=True)
def small(monkeypatch):
    monkeypatch.setattr(wide, "STEPS", {"physics": [0, 3, 6, 9, 12, 18], "ai": [0, 6, 12, 18]})
    monkeypatch.setattr(wide, "DAYS", 2)
    monkeypatch.setattr(wide, "MEMBERS", 11)
    grid = wide.BOX[3] * wide.BOX[4]

    @contextmanager
    def opened(message, param, step, day, hour=0):
        said = json.loads(message)
        assert said[0] == param and str(said[1]) == step.split("-")[-1] and day == "20261227"
        yield said

    def everywhere(said):
        """The places first, each a tenth more than the last, and then the map, warmer to the east by a hundredth a column."""
        plus = said[0] == "2t"
        return value(*said) + np.concatenate([np.arange(len(PLACES)) / 10 * plus, np.tile(np.arange(wide.BOX[4]) / 100 * plus, wide.BOX[3])])

    monkeypatch.setattr(grib, "opened", opened)
    monkeypatch.setattr(grib, "everywhere", everywhere)
    monkeypatch.setattr(grib, "nearest", lambda said: list(range(len(PLACES))))
    monkeypatch.setattr(grib, "points", lambda said, *box: len(PLACES) + np.arange(grid).reshape(box[3:]))


def make(tmp_path, host) -> dict | None:
    if not wide.make(DAY, tmp_path, lambda day, wanted: [wide.read_part(host, day, p) for p in wanted]):
        return None
    return json.loads((tmp_path / "forecast.json").read_text())


def frames(tmp_path, name: str) -> np.ndarray:
    raw = np.frombuffer(gzip.decompress((tmp_path / "map" / f"{name}.bin").read_bytes()), np.uint8).reshape(-1, *wide.BOX[3:])
    return np.cumsum(raw, axis=0, dtype=np.uint8)


def test_a_city_gets_every_field_at_every_step(tmp_path):
    got = make(tmp_path, Shelf())
    physics, ai = got["physics"], got["ai"]
    assert got["run"] == "2026-12-27" and got["steps"]["ai"] == [0, 6, 12, 18]
    assert physics["temperature"][CITY] == pytest.approx([20.7, 21.0, 21.3, 21.6, 21.9, 22.5]) and ai["temperature"][CITY] == pytest.approx([21.7, 22.3, 22.9, 23.5])
    assert ai["wind"][CITY] == [18] * 4 and ai["cloud"][CITY] == [25] * 4 and ai["pressure"][CITY] == [1010] * 4
    # Air that moves east and south comes from the north-west: 323 degrees, clockwise from north.
    assert ai["from"][CITY] == [323] * 4
    # At 20.7° with a dew point of 10°, by the tables, the air is half full.
    assert physics["humidity"][CITY][0] == 50
    # Rain is what fell in each six hours. It cannot fall below nothing, though the file's sum sank by a hair.
    assert physics["rain"][CITY] == ai["rain"][CITY] == [4, 0, 5]
    # No gust before the start. The file calls the later ones by another name.
    assert physics["gust"][CITY] == [None, 36, 36, 36, 43, 36] and "gust" not in ai


def test_the_other_fifty_runs_become_a_range_and_chances(tmp_path):
    got = make(tmp_path, Shelf())["ensemble"]
    # Members 1 to 11 each a degree warmer: the tenth lowest percent is member 2, the middle 6, and the highest tenth begins at 10.
    assert [got["low_middle_high"][i][0] for i in range(3)] == [[pytest.approx(20 + 1.2 + m), pytest.approx(20 + 3.6 + m)] for m in (2, 6, 10)]
    assert got["wet"][CITY] == [24, 48] and got["soaked"][CITY] == [5, 5] and got["blown"][CITY] == [0, 0]


def test_the_map_reads_back(tmp_path):
    got = make(tmp_path, Shelf())
    layers, there = got["map"]["layers"], lambda name, layer: (frames(tmp_path, name) / layers[layer][0] - layers[layer][1])[:, ROW, COLUMN]
    assert (got["map"]["rows"], got["map"]["columns"]) == (67, 67) and frames(tmp_path, "ai-temperature").shape == (4, 67, 67)
    assert there("ai-temperature", "temperature") == pytest.approx([21.3, 21.9, 22.5, 23.1], abs=0.21)
    assert there("physics-east", "east") == pytest.approx([3] * 4) and there("physics-north", "north") == pytest.approx([-4] * 4)
    assert there("ai-rain", "rain") ** 2 == pytest.approx([0, 4, 0, 5], abs=0.15)


def test_a_field_that_is_missing_is_a_hole_for_a_city_and_stops_a_map(tmp_path):
    got = make(tmp_path, Shelf(without={("tcc", 6)}))
    assert got["ai"]["cloud"][CITY] == [25, None, 25, 25]
    with pytest.raises(ValueError):
        make(tmp_path, Shelf(without={("2t", 6)}))


def test_a_run_that_is_not_all_out_writes_nothing(tmp_path):
    assert make(tmp_path, Shelf(no_file="36h-enfo-ef")) is None
    assert not list(tmp_path.iterdir())


def test_it_asks_for_the_files_that_ecmwf_has(monkeypatch):
    monkeypatch.undo()
    asked = wide.parts(DAY)
    names = [p.file for p in asked]
    assert len(names) == len(set(names)) == 85 + 61 + 15 + 2
    assert "20261227/00z/aifs-single/0p25/oper/20261227000000-360h-oper-fc" in names and "20261227/00z/ifs/0p25/enfo/20261227000000-348h-enfo-ef" in names
    assert wide.AT_ONCE <= sources.google().at_once and wide.AT_ONCE % wide.WORKERS == 0
