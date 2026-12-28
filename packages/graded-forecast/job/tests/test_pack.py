"""The files for the page, and the page's own sums over them, held to the job's."""
import dataclasses
import gzip
import json
import subprocess
from datetime import date, datetime, timezone
from pathlib import Path

import numpy as np
import pytest

from job import clever, correct, grade, larger, monthly, pack, table
from job.archive import Archive
from job.places import PLACES
from job.tests.test_correct import FIRST, LAST, OFFICE, fill, few_trees, made, write  # noqa: F401

HERE = Path(__file__).parent


@pytest.fixture(scope="module")
def packed(tmp_path_factory):
    """Two hundred made-up days, replayed and packed. The learning ends early, so that there is a period to score."""
    root, keep = tmp_path_factory.mktemp("world"), (table.read, correct.TREES_ROUNDS, correct.RAIN_TREES_ROUNDS, larger.ROUNDS, larger.NETS)
    table.read = lambda archive, last, first=FIRST: keep[0](archive, last, first)
    correct.TREES_ROUNDS = correct.RAIN_TREES_ROUNDS = 40
    larger.ROUNDS, larger.NETS = 2, 1
    try:
        t = made()
        t.physics[4, 150, 2, 0], t.truth[6, 170, 1], t.ai_mm[0, 160, 0] = np.nan, np.nan, 0.9999
        archive = write(t, root / "archive")
        fill(archive)
        names = pack.pack(archive, root / "site", datetime(2026, 12, 21, 9, 30, tzinfo=timezone.utc)) + pack.pack_models(archive, root / "site")
        yield archive, root / "site", names, table.read(archive, LAST)
    finally:
        table.read, correct.TREES_ROUNDS, correct.RAIN_TREES_ROUNDS, larger.ROUNDS, larger.NETS = keep


def read(site: Path, name: str) -> dict:
    return json.loads((site / name).read_text())


def test_every_file_is_there_and_small(packed):
    _, site, names, _ = packed
    assert set(names) == {"today.json", "league.json", "league-rain.json", "failures.json", "night.json", "columns.json", "others.json", "workshop.json", "workshop.bin", "trees.json", "models.json", "grove.json",
                          *(f"{kind}/{p.id}.bin" for kind in ("city", "others") for p in PLACES)}
    assert (site / "today.json").stat().st_size < 60_000 and (site / "league.json").stat().st_size < 120_000


def test_a_city_file_reads_back(packed):
    _, site, _, t = packed
    about, raw = read(site, "columns.json"), np.frombuffer(gzip.decompress((site / "city" / f"{PLACES[4].id}.bin").read_bytes()), np.uint8)
    whole = raw.reshape(2, -1).T.reshape(-1).view("<i2").reshape(len(about["columns"]), about["days"])
    names = [name for name, _ in about["columns"]]
    assert about["first"] == str(FIRST) and about["days"] == t.runs
    got = whole[names.index("physics_am_3")]
    assert got[150] == pack.MISSING and got[151] == round(t.physics[4, 151, 2, 0] * 100)
    assert (whole[names.index("rain")] == np.where(np.isnan(t.wet[4, :t.runs]), pack.MISSING, t.wet[4, :t.runs])).all()


def test_the_newest_run_and_yesterday(packed):
    _, site, _, t = packed
    got = read(site, "today.json")
    r = t.runs - 1
    assert got["run"] == str(LAST) and got["pm"]["ai"][3] == [pytest.approx(x, abs=0.006) for x in t.ai[3, r, :, 1]]
    assert got["last"]["day"] == str(LAST) and got["last"]["airport"][1][3] == t.truth[3, r, 1]
    assert got["last"]["said"]["ai"][1][3] == pytest.approx(t.ai[3, r - 1, 0, 1], abs=0.006)
    line = read(site, "night.json")
    assert line["won"][line["closest"]] == max(line["won"].values()) == line["cities"] and line["of"] == 30


@pytest.mark.parametrize("limit, whole", [(1.0010000000000001, 1001), (1.001, 1001), (1.0009999999, 1000), (-0.0005, -1), (2.5, 2500), (float("inf"), 10**9), (1e-35, 0)])
def test_a_limit_in_thousandths_sends_every_value_the_same_way(limit, whole):
    assert pack.largest(limit) == whole
    if whole < 10**9:
        assert whole / 1000 <= limit < (whole + 1) / 1000


def test_the_page_comes_to_the_same_numbers(packed):
    """Node runs the page's own code over the packed files: ten rows of the Board with their intervals, two cities, the
    30-day fix, a thousand forecasts by each set of trees, what moved a hundred of them, against LightGBM's own SHAP values,
    and the features that the workshop makes."""
    archive, site, _, t = packed
    fits, dice = monthly.load(archive, LAST)[1], np.random.default_rng(8)
    asks = {"running": {}}
    for what, forest, x in (("temperature", fits["trees"], correct.tree_inputs(t)), ("rain", fits["rain-trees"], correct.rain_tree_inputs(t)), ("grove", fits["grove"], clever.told(t).x)):
        told = x.reshape(-1, x.shape[-1])[dice.choice(np.prod(x.shape[:-1]), 1000, replace=False)]
        assert np.isnan(told).any()
        asks[what] = {"told": monthly.plain(told, 9), "votes": forest.predict(told, raw_score=True).tolist(), "shap": forest.predict(told[:100], pred_contrib=True).tolist()}
    again = correct.running(t)
    for n in (0, OFFICE):
        asks["running"][PLACES[n].id] = monthly.plain(again[n, :, 2, 1], 6)
    # The workshop's file holds tenths of a degree and hundredths of a chance, so the job's own features are made from those too.
    rough = dataclasses.replace(t, chance=np.round(t.chance, 2), **{name: np.round(getattr(t, name), 1) for name in ("physics", "ai", "rivals", "truth")})
    told, some = clever.told(rough), np.stack([dice.integers(0, most, 1500) for most in (len(PLACES), t.runs, 2)], axis=1)
    names = [name for name in told.names if name != "lead"]
    asks["features"] = {"names": names, "at": some.tolist(), "values": monthly.plain(told.x[some[:, 0], some[:, 1], 0, some[:, 2]][:, [told.names.index(name) for name in names]], 3)}
    (site.parent / "asks.json").write_text(json.dumps(asks))
    done = subprocess.run(["node", str(HERE.parent.parent / "tests" / "same-as-python.ts"), str(site), str(site.parent / "asks.json")], capture_output=True, text=True)
    assert done.returncode == 0, done.stdout + done.stderr
    assert "The page agrees" in done.stdout


def test_the_page_can_open_our_models(packed):
    """What went into the newest forecasts gives the numbers that were saved, and the lot of past ones is of the year before."""
    _, site, _, t = packed
    got, r = read(site, "models.json"), t.runs - 1
    numbers = lambda x: np.array(x, dtype=float)
    assert got["run"] == str(LAST) and got["month"] == "2026-12-01" and got["temperature"]["inputs"] == correct.NAMES
    told, fit = numbers(got["temperature"]["told"]), numbers(got["temperature"]["line"])
    angle = told[..., 9:11]
    line = fit[..., 0] + (fit[..., 1:3] * told[..., :2]).sum(-1) + (fit[..., 3:] * angle).sum(-1)
    there = ~np.isnan(line) & ~np.isnan(t.line[:, r])
    assert there.sum() > 200 and np.abs(line - t.line[:, r])[there].max() < 0.02
    for what, inputs in (("temperature", 13), ("rain", 8)):
        lot = got[what]["many"]
        assert len(lot["moved"]) == len(lot["inputs"]) == inputs and len(lot["moved"][0]) == len(lot["inputs"][0]) == pack.MANY
        assert got[what]["learned_from"] > pack.MANY


def test_the_history_that_is_kept_for_the_page_has_an_end(packed, monkeypatch):
    t = packed[3]
    monkeypatch.setattr(pack, "MOST_DAYS", 50)
    about, tables = pack.cities(t, pack.columns(t))
    assert about["days"] == 50 and about["first"] == str(t.day(t.runs - 50)) and len(tables["delhi"]) == 50 * len(about["columns"]) * 2
    assert grade.league(t)["v"] == 1
