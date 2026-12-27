"""The small files that the page reads. They are made from the archive after each run of the job, and are not kept in it.

    python -m job.pack --archive ARCHIVE --site SITE

`today.json` holds the newest run and the last graded day, `league.json` the Board, `failures.json` the worst misses, `trees.json` this month's trees, `models.json`
what went into our own models for the newest run, and `city/delhi.bin` everything about one city, from which the page can work
out any row of the Board again.
"""
import argparse
import gzip
import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np

from . import correct, grade, monthly, table
from .archive import Archive
from .places import PLACES
from .table import LEADS, RAINY, SLOTS, Table

MISSING = -32768
MOST_DAYS = 1200                        # in a city's file, which keeps it under 200 KB, or 75 compressed. The oldest days go first
HUNDREDTHS, THOUSANDTHS, MILLIONTHS = 100, 1000, 1_000_000


# --- A city's whole history ---------------------------------------------------------------------------------------------
def columns(t: Table) -> list[tuple[str, int, np.ndarray]]:
    """Every column of a city's table: its name, by what its whole numbers are to be divided, and its values [place, day]. A
    forecast stands in the row of the day it was made, and what happened in the row of the day it happened."""
    out = [(f"{name}_{slot}", HUNDREDTHS, a[:, :t.runs, s]) for name, a in (("airport", t.truth), ("analysis", t.analysis)) for s, slot in enumerate(SLOTS)]
    out += [("rain", 1, t.wet[:, :t.runs]), ("live", 1, np.broadcast_to(t.live, (len(PLACES), t.runs)))]
    for name, a in (("physics", t.physics), ("ai", t.ai), ("line", t.line), ("ours", t.ours), ("half", t.half)):
        out += [(f"{name}_{slot}_{lead + 1}", HUNDREDTHS, a[:, :, lead, s]) for s, slot in enumerate(SLOTS) for lead in range(LEADS)]
    # Rain is rounded down, so that a day of 0.96 mm does not become one of 1 mm, which counts as a yes.
    out += [(f"{name}_mm_{lead + 1}", 10, np.floor(a[:, :, lead] * 10) / 10) for name, a in (("physics", t.physics_mm), ("ai", t.ai_mm)) for lead in range(LEADS)]
    out += [(f"{name}_chance_{lead + 1}", 1000, a[:, :, lead]) for name, a in (("ensemble", t.chance), ("ours", t.rain_ours), ("trees", t.rain_trees)) for lead in range(LEADS)]
    return out


def cities(t: Table) -> tuple[dict, dict[str, bytes]]:
    """What the columns are, and each city's table as 16-bit whole numbers, one column after another. The low byte of every
    number comes first and then the high bytes, which takes a fifth off the compressed file."""
    all_of_them, first = columns(t), max(0, t.runs - MOST_DAYS)
    values = np.stack([np.round(a[:, first:] * by) for _, by, a in all_of_them], axis=1)
    whole = np.where(np.isnan(values), MISSING, values).astype("<i2")
    about = {"v": 1, "first": str(t.day(first)), "days": t.runs - first, "missing": MISSING, "columns": [[name, by] for name, by, _ in all_of_them]}
    return about, {p.id: whole[n].reshape(-1).view(np.uint8).reshape(-1, 2).T.tobytes() for n, p in enumerate(PLACES)}


# --- The newest forecasts -----------------------------------------------------------------------------------------------
def today(archive: Archive, t: Table) -> dict:
    """The newest run, and the last graded day with what was said of it the day before."""
    r = t.runs - 1
    run = archive.read("runs", t.day(r)) or {}
    temperature, rain = grade.said(t)
    say = lambda a, places: grade.tidy(a, places)
    out = {"v": 1, "run": str(t.day(r)), "saved_at": run.get("saved_at"), "late": run.get("late"), "models": run.get("models")}
    for s, slot in enumerate(SLOTS):
        out[slot] = {name: say(temperature[i, :, r, :, s], 2) for i, name in enumerate(grade.TEMPERATURE)} | {"half": say(t.half[:, r, :, s], 2)}
        if f"recent_{slot}" in run:
            out[slot]["recent"] = run[f"recent_{slot}"]
    out["rain"] = {name: say(rain[i, :, r], 3) for i, name in enumerate(grade.RAIN)} | {"physics_mm": say(t.physics_mm[:, r], 1), "ai_mm": say(t.ai_mm[:, r], 1)}
    graded = [d for d in range(t.runs) if not np.isnan(t.truth[:, d]).all()]
    if graded and graded[-1] > 0:
        d = graded[-1]
        day = archive.read("days", t.day(d)) or {}
        last = {"day": str(t.day(d)), "state": day.get("state", "final"), "airport": say(t.truth[:, d].T, 1), "analysis": say(t.analysis[:, d].T, 1), "rain": say(t.wet[:, d], 0)}
        last["said"] = {name: say(temperature[i, :, d - 1, 0].T, 2) for i, name in enumerate(grade.TEMPERATURE)}
        last["said_rain"] = {name: say(rain[i, :, d - 1, 0], 3) for i, name in enumerate(grade.RAIN)}
        last["crowd"] = day.get("crowd")
        out["last"] = last
    return out


def night(new: dict) -> dict | None:
    """One line for the site's home page: who was closest on the last graded evening, in how many cities, and by how much."""
    if "last" not in new:
        return None
    happened = np.array(new["last"]["airport"][1], dtype=float)
    miss = np.array([np.abs(np.array(new["last"]["said"][name][1], dtype=float) - happened) for name in grade.TEMPERATURE])
    miss = miss[:, ~np.isnan(miss).any(axis=0)]
    if not miss.shape[1]:
        return None
    best = miss.min(axis=0)
    won = {name: int((miss[i] <= best + 1e-9).sum()) for i, name in enumerate(grade.TEMPERATURE)}
    closest = max(won, key=won.get)
    return {"v": 1, "day": new["last"]["day"], "closest": closest, "cities": won[closest], "of": miss.shape[1],
            "miss": round(float(miss[grade.TEMPERATURE.index(closest)].mean()), 2), "won": won}


# --- This month's trees -------------------------------------------------------------------------------------------------
def largest(limit: float) -> int:
    """The largest whole thousandth that is no more than a limit, whatever the limit's last bits are. A limit without end, which
    only tells a value from a missing one, becomes a million."""
    if np.isinf(limit):
        return MILLIONTHS * THOUSANDTHS
    whole = int(np.floor(limit * THOUSANDTHS)) + 1
    while whole / THOUSANDTHS > limit:
        whole -= 1
    return whole


def trees(text: str) -> dict:
    """LightGBM's own file, made small. Each tree is a list of forks and a list of ends. A fork asks whether one of the
    inputs, in whole thousandths, is no more than a number, and goes left if so. Ends are numbered from -1 down. `gap` says
    where an input that is missing goes: 1 is left, 0 right, and 2 means that it counts as zero. The last two lists say how
    many of the forecasts it learned from came to each fork and each end, from which SHAP values are worked out."""
    head, *blocks = text.split("\nTree=")
    fields = lambda block: dict(line.split("=", 1) for line in block.splitlines() if "=" in line)
    out = {"inputs": fields(head)["feature_names"].split(), "trees": []}
    for block in blocks:
        f = fields(block.split("\nend of trees")[0])
        numbers = lambda name, kind=int: [kind(x) for x in f[name].split()] if f.get(name) else []
        kinds = numbers("decision_type")
        if any(k & 1 for k in kinds) or numbers("num_cat") != [0]:
            raise ValueError("These trees have a fork that is no question of more or less")
        most = [largest(x) for x in numbers("threshold", float)]
        gap = [(k >> 1 & 1) if k >> 2 & 3 == 2 else 2 for k in kinds]
        out["trees"].append([numbers("split_feature"), most, numbers("left_child"), numbers("right_child"), gap,
                             [round(x * MILLIONTHS) for x in numbers("leaf_value", float)], numbers("internal_count"), numbers("leaf_count")])
    return out


# --- What went into our own models ----------------------------------------------------------------------------------------
MANY = 500


def many(forest, inputs: np.ndarray, known: np.ndarray, month: int, places: int = 3) -> dict:
    """Five hundred forecasts of the year before the month, by lot, and by how much each input moved each of them. One list an
    input. The lot falls the same way all month."""
    rows = inputs[:, max(0, month - 365):month][known[:, max(0, month - 365):month]]
    rows = rows[~np.isnan(rows).any(axis=1)]
    picked = rows[np.random.default_rng(4).choice(len(rows), min(MANY, len(rows)), replace=False)]
    return {"moved": monthly.plain(forest.predict(picked, pred_contrib=True)[:, :-1].T, places), "inputs": monthly.plain(picked.T, places)}


def usual_inputs(x: np.ndarray, learned: np.ndarray) -> list:
    """The average of what a straight-line fit learned from, for each city and lead. An input's push is measured from here."""
    use = (learned & ~np.isnan(x).any(axis=-1))[..., None]
    counts = use.sum(axis=1)
    return monthly.plain(np.divide(np.where(use, x, 0).sum(axis=1), counts, out=np.full(counts.shape[:-1] + x.shape[-1:], np.nan), where=counts > 0), 5)


def models(archive: Archive, t: Table) -> dict[str, dict]:
    """`trees.json`, and `models.json`: what each of our models was told for the newest run, and what the fits are."""
    r = t.runs - 1
    if (found := monthly.load(archive, t.day(r))) is None:
        return {}
    (month, fits), text = found, lambda name: (archive.root / "models" / str(found[0]) / name).read_text()
    m = t.index(month)
    told, wet_told = correct.tree_inputs(t), correct.rain_tree_inputs(t)
    learned = correct.known_before(t, m, correct.KNOWN_AFTER) & ~np.isnan(correct.at_target(t, t.truth) - (t.physics + t.ai))
    wet_learned = correct.known_before(t, m, correct.RAIN_AFTER)[..., 0] & ~np.isnan(correct.at_target(t, t.wet)) & ~np.isnan(correct.rain_inputs(t)).any(axis=3)
    head = {"v": 1, "month": str(month)}
    return {
        "trees.json": head | {"temperature": trees(text("trees.txt")), "rain": trees(text("rain-trees.txt"))},
        "models.json": head | {
            "run": str(t.day(r)),
            "temperature": {"inputs": correct.NAMES, "told": monthly.plain(told[:, r], 3), "line": monthly.plain(fits["line"]), "line_usual": usual_inputs(correct.line_inputs(t), learned),
                            "learned_from": int(learned.sum()), "many": many(fits["trees"], told, learned, m)},
            "rain": {"inputs": correct.RAIN_NAMES, "told": monthly.plain(wet_told[:, r], 3), "line": monthly.plain(fits["rain"]), "line_usual": usual_inputs(correct.rain_inputs(t), wet_learned),
                     "learned_from": int((wet_learned & RAINY[:, None, None]).sum()), "many": many(fits["rain-trees"], wet_told, wet_learned & RAINY[:, None, None], m)}}}


# --- All of it ----------------------------------------------------------------------------------------------------------
def write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data) if isinstance(data, bytes) else path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n")


def newest(archive: Archive) -> Table:
    """The archive as arrays, up to the newest run."""
    about = archive.root / "history" / "about.json"
    ends = [date.fromisoformat(json.loads(about.read_text())["last_run"])] if about.exists() else []
    return table.read(archive, max([*archive.all("runs")[-1:], *ends]))


def pack(archive: Archive, site: Path, now: datetime) -> list[str]:
    """Writes the forecasts, the grades and each city's history. Returns the files' names."""
    t = newest(archive)
    made = {"made_at": f"{now:%Y-%m-%dT%H:%M:%SZ}"}
    new = today(archive, t)
    files = {"today.json": new | made, "league.json": grade.league(t) | made, "failures.json": {"v": 1} | grade.failures(t)}
    if (line := night(new)) is not None:
        files["night.json"] = line
    files["columns.json"], tables = cities(t)
    # Compressed here, because no server compresses a file of a kind it does not know. The page opens them itself.
    files |= {f"city/{place}.bin": gzip.compress(data, 9, mtime=0) for place, data in tables.items()}
    for name, data in files.items():
        write(site / name, data)
    return list(files)


def pack_models(archive: Archive, site: Path) -> list[str]:
    """Writes what the page needs to open our own models. It stands apart, so that a broken fit never holds back the rest."""
    files = models(archive, newest(archive))
    for name, data in files.items():
        write(site / name, data)
    return list(files)


def main() -> int:
    ask = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ask.add_argument("--archive", type=Path, required=True, help="a checkout of the archive's branch")
    ask.add_argument("--site", type=Path, required=True, help="where the files go")
    asked = ask.parse_args()
    archive = Archive(asked.archive)
    for name in pack(archive, asked.site, datetime.now(timezone.utc)) + pack_models(archive, asked.site):
        if not name.startswith("city/") or name == f"city/{PLACES[0].id}.bin":
            print(f"{name}: {(asked.site / name).stat().st_size / 1000:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
