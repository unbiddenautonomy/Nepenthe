"""Our corrections, on two hundred made-up days where the truth is known. Above all: nothing from the future gets in."""
import json
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd
import pytest

from job import clever, correct, daily, larger, monthly, table
from job.archive import Archive
from job.places import PLACES
from job.table import KNOWN_AFTER, LEADS, RAINY
from job.tests.test_daily import Made, decoder  # noqa: F401, the small world of the daily job

FIRST, LAST = date(2026, 6, 15), date(2026, 12, 20)
OFFICE = next(n for n, p in enumerate(PLACES) if not p.live)


def made(seed: int = 7) -> table.Table:
    """Forecasts with a lean of their own for each city, and what then happened."""
    dice, t = np.random.default_rng(seed), table.empty(FIRST, LAST)
    t.truth[:] = 20 + dice.normal(0, 3, t.truth.shape).round()
    happened = correct.at_target(t, t.truth)
    lean = dice.normal(0, 1, (len(PLACES), 1, 1, 2))
    t.physics[:] = (happened - 1 + lean + dice.normal(0, 1.2, t.ai.shape)).round(2)
    t.ai[:] = (happened + 0.5 - lean + dice.normal(0, 1, t.ai.shape)).round(2)
    t.rivals[:] = (happened[..., None] + lean[..., None] * [1.5, 1, 0.5, 0, -0.5] + np.random.default_rng(seed + 1).normal(0, 1.1, t.rivals.shape)).round(2)
    wet = dice.random(t.wet.shape) < 0.35
    t.wet[:] = np.where(RAINY[:, None], wet, np.nan)
    falls = correct.at_target(t, wet) * dice.gamma(2, 3, t.ai_mm.shape) + dice.exponential(0.4, t.ai_mm.shape)
    t.physics_mm[:], t.ai_mm[:], t.chance[:] = falls.round(2), (falls * 0.8).round(2), np.clip(falls / 8, 0, 1).round(4)
    return t


@pytest.fixture(autouse=True)
def few_trees(monkeypatch):
    monkeypatch.setattr(correct, "TREES_ROUNDS", 15)
    monkeypatch.setattr(correct, "RAIN_TREES_ROUNDS", 15)
    monkeypatch.setattr(larger, "ROUNDS", 2)
    monkeypatch.setattr(larger, "NETS", 1)


@pytest.fixture(scope="module")
def world():
    return made()


def shuffled(t: table.Table, run: int, strictly: bool) -> table.Table:
    """The same table with every outcome that was not known by a run, or before it, put in another order and moved."""
    dice, out = np.random.default_rng(99), table.Table(**{k: v.copy() if isinstance(v, np.ndarray) else v for k, v in vars(t).items()})
    for n in range(len(PLACES)):
        for series, after in ((out.truth[n, :, 0], KNOWN_AFTER[n, 0]), (out.truth[n, :, 1], KNOWN_AFTER[n, 1]), (out.wet[n], KNOWN_AFTER[n, 1])):
            later = np.arange(len(series)) + after >= run if strictly else np.arange(len(series)) + after > run
            series[later] = 1 - series[later] if series is out.wet[n] else dice.permutation(series[later]) + 11
    return out


def test_shuffling_everything_that_came_later_changes_nothing(world):
    month, run = date(2026, 12, 1), world.index(date(2026, 12, 12))
    start = world.index(month)
    fits, blind = monthly.fit(world, month), monthly.fit(shuffled(world, start, strictly=True), month)
    for name in ("line", "rain"):
        assert np.array_equal(fits[name], blind[name], equal_nan=True), name
    for name in ("trees", "rain-trees", "grove"):
        assert fits[name].model_to_string() == blind[name].model_to_string(), name
    assert all(np.array_equal(a, b) for one, two in zip(fits["net"]["nets"], blind["net"]["nets"]) for a, b in zip(one, two))
    everything = lambda t: monthly.apply(t, month, fits, range(start, run + 1)) | monthly.apply_larger(t, clever.told(t), fits, range(start, run + 1))
    said, guessed = everything(shuffled(world, 10**6, True)), everything(shuffled(world, run, strictly=False))
    for name in said:
        assert np.array_equal(said[name], guessed[name], equal_nan=True), name


def test_the_shuffle_would_catch_a_peek(world):
    """The day before, the same shuffle does change what is said, because the last known outcomes matter."""
    run = world.index(date(2026, 12, 12))
    peeked = correct.running(shuffled(world, run - 1, strictly=False))[:, run]
    assert (np.abs(peeked - correct.running(world)[:, run]) > 0.1).mean() > 0.6


def test_the_30_day_fix_is_the_average_that_a_person_would_work_out(world):
    run = world.index(date(2026, 12, 12))
    for n, lead, s, last in ((0, 1, 0, run), (3, 4, 1, run - 1), (OFFICE, 2, 0, run - 4)):
        errors = [world.truth[n, d, s] - world.ai[n, d - lead, lead - 1, s] for d in range(last - 29, last + 1)]
        assert correct.running(world)[n, run, lead - 1, s] == pytest.approx(world.ai[n, run, lead - 1, s] + sum(errors) / 30)


def test_with_too_few_known_days_there_is_no_fix_and_no_fit(world):
    assert np.isnan(correct.running(world)[0, 9, 0, 0]) and not np.isnan(correct.running(world)[0, 10, 0, 0])
    assert np.isnan(correct.fit_line(world, 60)).all() and not np.isnan(correct.fit_line(world, 100)).any()


def test_the_line_finds_a_line():
    t = made()
    t.truth[:] = 20 + 5 * np.sin(np.arange(t.truth.shape[1]) / 9)[None, :, None]
    t.physics[:], t.ai[:] = correct.at_target(t, t.truth) * 2 - 7, np.random.default_rng(1).normal(20, 3, t.ai.shape)
    said = correct.line(t, correct.fit_line(t, 150), slice(150, 160))
    assert np.abs(said - correct.at_target(t, t.truth)[:, 150:160]).max() < 0.02


def test_the_logistic_fit_is_at_the_bottom_of_its_curve():
    dice = np.random.default_rng(3)
    x = np.c_[np.ones(400), dice.normal(size=(400, 3))]
    y = (dice.random(400) < 1 / (1 + np.exp(-x @ [0.5, 1, -2, 0]))).astype(float)
    loss = lambda w: np.logaddexp(0, -(2 * y - 1) * (x @ w)).sum() + 0.5 * (w[1:] ** 2).sum()
    w = correct.logistic(x, y)
    assert all(loss(w) < loss(w + step) for step in 0.01 * np.r_[np.eye(4), -np.eye(4)])


def test_the_band_follows_the_paper_one_known_day_at_a_time(world):
    given = np.round(correct.at_target(world, world.truth) + np.random.default_rng(5).normal(0, 1.5, world.ai.shape), 2)
    half = np.full(given.shape, np.nan)
    correct.half_band(world, given, half, range(world.runs))
    n, lead, s = 2, 3, 1
    miss, level, seen, by_hand = np.abs(correct.at_target(world, world.truth) - given)[n, :, lead - 1, s], 0.8, [], {}
    for run in range(world.runs):
        if (old := run - 1 - lead) >= 0:        # the evening of the day before is known now
            seen.append(miss[old])
            if old in by_hand:
                level += 0.005 * ((miss[old] > by_hand[old]) - 0.2)
        if len(seen) >= 30:
            by_hand[run] = round(float(np.quantile(seen[-90:], min(1, max(0, level)))), 2)
    assert [half[n, r, lead - 1, s] for r in by_hand] == list(by_hand.values())
    assert np.isnan(half[n, :min(by_hand), lead - 1, s]).all()


def test_a_missing_model_leaves_a_hole_and_not_a_guess():
    t, month = made(), date(2026, 12, 1)
    fits, run = monthly.fit(t, month), t.index(date(2026, 12, 12))
    t.physics[4, run, 2, 0], t.chance[4, run, 1] = np.nan, np.nan
    said = {name: a[4, 0] for name, a in monthly.apply(t, month, fits, range(run, run + 1)).items()}
    assert np.isnan([said["line"][2, 0], said["ours"][2, 0], said["half_band"][2, 0], said["rain_ours"][1], said["rain_trees"][1]]).all()
    assert not np.isnan([said["running"][2, 0], said["ours"][2, 1], said["ours"][1, 0], said["rain_ours"][0], said["rain_usual"][1]]).any()


def write(t: table.Table, root) -> Archive:
    """The made-up days as an archive's history."""
    (root / "history").mkdir(parents=True)
    ids, n_runs = np.array([p.id for p in PLACES]), t.runs
    stamps = pd.date_range(FIRST, periods=n_runs + LEADS)
    rows = []
    for name, warm, mm in (("ifs", t.physics, t.physics_mm), ("aifs", t.ai, t.ai_mm)):
        n, r, lead, s = (i.ravel() for i in np.indices(warm.shape))
        rows.append(pd.DataFrame({"run": stamps[r], "id": ids[n], "model": name, "param": "2t", "step": 24 * (lead + 1) + 12 * s, "v": warm.ravel()}))
        total = np.concatenate([np.zeros((len(PLACES), n_runs, 1)), np.cumsum(mm, axis=2)], axis=2)
        n, r, lead = (i.ravel() for i in np.indices(total.shape))
        rows.append(pd.DataFrame({"run": stamps[r], "id": ids[n], "model": name, "param": "tp", "step": 24 * (lead + 1), "v": total.ravel()}))
    pd.concat(rows).to_parquet(root / "history" / "forecasts.parquet")
    n, r, lead, s, m = (i.ravel() for i in np.indices(t.rivals.shape))
    pd.DataFrame({"run": stamps[r], "id": ids[n], "model": np.array(table.WEATHER[2:])[m], "step": 24 * (lead + 1) + 12 * s, "v": t.rivals.ravel()}).to_parquet(root / "history" / "rivals.parquet")
    n, r, lead = (i.ravel() for i in np.indices(t.chance.shape))
    pd.DataFrame({"run": stamps[r], "id": ids[n], "lead": lead + 1, "chance_over_1mm": 100 * t.chance.ravel()}).to_parquet(root / "history" / "rain-chance.parquet")
    n, d = (i.ravel() for i in np.indices((len(PLACES), n_runs)))
    pd.DataFrame({"id": ids[n], "day": stamps[d], "am": t.truth[n, d, 0], "pm": t.truth[n, d, 1], "hours": 24, "wet": np.nan_to_num(t.wet[n, d])}).to_parquet(root / "history" / "airports.parquet")
    (root / "history" / "about.json").write_text(json.dumps({"last_run": str(LAST), "last_day": str(LAST)}))
    return Archive(root)


def test_the_archive_reads_back_as_the_same_table(world, tmp_path):
    back = table.read(write(world, tmp_path / "archive"), LAST, FIRST)
    for name in ("physics", "ai", "rivals", "physics_mm", "ai_mm", "chance"):
        assert np.allclose(getattr(back, name), getattr(world, name), equal_nan=True), name
    assert np.array_equal(back.truth[:, :back.runs], world.truth[:, :back.runs]) and np.array_equal(back.wet[:, :back.runs], world.wet[:, :back.runs], equal_nan=True)


@pytest.fixture
def archive(world, tmp_path, monkeypatch):
    out = write(world, tmp_path / "archive")
    read = table.read
    monkeypatch.setattr(table, "read", lambda a, last, first=FIRST: read(a, last, first))
    return out


def fill(archive: Archive) -> None:
    got, month, fits = monthly.replay(table.read(archive, LAST), date(2026, 11, 1))
    monthly.write_history(archive.root / "history", date(2026, 11, 1), got)
    monthly.save(archive, month, fits)


def test_the_daily_job_saves_what_the_replay_would_have_said(archive):
    fill(archive)
    small = Made("2026-12-21T09:17")
    for day in range(21, 25):
        for clock in ("01:17", "09:17", "13:47"):
            small.clock = datetime.fromisoformat(f"2026-12-{day}T{clock}").replace(tzinfo=timezone.utc)
            assert daily.run(archive, archive.root.parent / "site", small).faults == []
    day = date(2026, 12, 24)
    saved = archive.read("runs", day)
    assert saved["models"] == "2026-12-01" and list(saved["am"]) == ["same", "physics", "ai", "line", "running", "ours", "half_band"]
    assert list(saved["rain"]) == ["same", "usual", "physics_mm", "ai_mm", "ensemble", "ours", "trees"]
    # A day later every outcome is in a file, and the same functions say the same of that run.
    small.clock += timedelta(days=1)
    daily.run(archive, archive.root.parent / "site", small)
    t = table.read(archive, day)
    month, fits = monthly.load(archive, day)
    again = {name: a[:, 0] for name, a in monthly.apply(t, month, fits, range(t.index(day), t.index(day) + 1)).items()}
    for s, slot in enumerate(("am", "pm")):
        for name in ("line", "running", "ours", "half_band"):
            assert monthly.plain(again[name][..., s], 2) == saved[slot][name], (slot, name)
    for name in ("usual", "ours", "trees"):
        assert monthly.plain(again[f"rain_{name}"], 4) == saved["rain"][name], name
    later = archive.read("rivals", day)
    assert later["models"] == "2026-12-01" and list(later["am"]) == [*table.WEATHER[2:], *table.LARGER, "half_band"] and t.live[t.index(day)]
    again = {name: a[:, 0] for name, a in monthly.apply_larger(t, clever.told(t), fits, range(t.index(day), t.index(day) + 1)).items()}
    for s, slot in enumerate(("am", "pm")):
        for name in (*table.LARGER, "half_band"):
            mine, theirs = again["team_half" if name == "half_band" else name][..., s], np.array(later[slot][name], dtype=float)
            assert np.allclose(mine, theirs, atol=0.011, equal_nan=True), (slot, name)


def test_what_a_run_keeps_is_all_that_the_trees_need(archive):
    """From the saved file alone, the saved trees come to the saved number."""
    fill(archive)
    day = date(2026, 12, 21)
    daily.run(archive, archive.root.parent / "site", Made("2026-12-21T09:17"))
    saved, trees = archive.read("runs", day), monthly.load(archive, day)[1]["trees"]
    for slot, evening in (("am", 0), ("pm", 1)):
        for n, lead in ((0, 1), (7, 3), (OFFICE, 5)):
            a, b, same = (saved[slot][name][n][lead - 1] for name in ("physics", "ai", "same"))
            angle = (day + timedelta(days=lead)).timetuple().tm_yday * 2 * np.pi / 365.25
            told = [a, b, a - b, *(saved[f"recent_{slot}"][name][n][lead - 1] for name in correct.RECENT), same, lead, np.sin(angle), np.cos(angle), n, evening]
            assert saved[slot]["ours"][n][lead - 1] == pytest.approx((a + b) / 2 + trees.predict(np.round([told], 3))[0], abs=0.0051)


def test_broken_corrections_do_not_stop_the_forecasts(archive):
    fill(archive)
    (archive.root / "models" / "2026-12-01" / "trees.txt").write_text("not trees")
    log = daily.run(archive, archive.root.parent / "site", Made("2026-12-21T09:17"))
    saved = archive.read("runs", date(2026, 12, 21))
    assert saved["models"] is None and saved["am"]["physics"][0][0] is not None and "ours" not in saved["am"]
    assert [fault.split(".")[0] for fault in log.faults] == ["Correcting the run of 2026-12-21 broke", "Our larger models for the run of 2026-12-21 broke", "Packing our models broke"]
    # The page still gets the new forecasts and every grade.
    packed = json.loads((archive.root.parent / "site" / "today.json").read_text())
    assert packed["run"] == "2026-12-21" and packed["pm"]["ai"][0][0] is not None


def test_a_run_uses_the_fits_of_a_month_that_had_begun(archive):
    fill(archive)
    assert monthly.load(archive, date(2026, 11, 30)) is None
    assert monthly.load(archive, date(2027, 1, 5))[0] == date(2026, 12, 1)


def test_the_months_from_a_day_to_another():
    assert monthly.months(date(2025, 11, 1), date(2026, 2, 3)) == [date(2025, 11, 1), date(2025, 12, 1), date(2026, 1, 1), date(2026, 2, 1)]
