"""Fits our corrections once a month, on everything known before the month began.

    python -m job.monthly --archive ARCHIVE --push             # this month's. It does nothing when they are there
    python -m job.monthly --archive ARCHIVE --replay           # once: every month since June 2025, as if it were then

The replay writes what our corrections would have said of every day in the history, each month with its own fit. Live and
replayed corrections come from the same functions, and no month's fit has seen a day of that month.
"""
import argparse
import json
import sys
from datetime import date, datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from . import clever, correct, larger, table
from .archive import Archive
from .places import PLACES
from .table import LARGER, LEADS, RAINY, SLOTS, Table

REPLAY_FROM = date(2025, 6, 1)      # the fifteen months before it are for learning


def months(first: date, last: date) -> list[date]:
    return [date(y, m, 1) for y in range(first.year, last.year + 1) for m in range(1, 13) if first <= date(y, m, 1) <= last]


def plain(a: np.ndarray, places: int = 6) -> list:
    """An array as lists, with None for NaN."""
    return [plain(x, places) for x in a] if a.ndim else None if np.isnan(a) else round(float(a), places) + 0.0


def fit(t: Table, month: date, told: clever.Told | None = None) -> dict:
    """All the fits of a month."""
    m, told = t.index(month), told or clever.told(t)
    return {"line": correct.fit_line(t, m), "rain": correct.fit_rain(t, m),
            "trees": correct.fit_trees(t, correct.tree_inputs(t), m), "rain-trees": correct.fit_rain_trees(t, correct.rain_tree_inputs(t), m),
            "grove": larger.fit_grove(t, told, m), "net": larger.fit_net(t, told, m)}


def save(archive: Archive, month: date, fits: dict) -> None:
    folder = archive.root / "models" / f"{month}"
    folder.mkdir(parents=True)
    about = {"line": "[city][days ahead][morning, evening]: constant, physics, AI, sine and cosine of the day of the year",
             "rain": "[city][days ahead]: constant, roots of physics and AI rain in mm, the ensemble's chance, sine and cosine"}
    for name, what in about.items():
        (folder / f"{name}.json").write_text(json.dumps({"v": 1, "month": str(month), "order": what, "fit": plain(fits[name])}) + "\n")
    for name in ("trees", "rain-trees", "grove"):
        fits[name].save_model(folder / f"{name}.txt")
    net, rounded = fits["net"], lambda a: plain(np.asarray(a, dtype=float))
    about = "names of the inputs, the middle and the usual size of each but the place, and for each network its weights and constants, layer by layer"
    (folder / "net.json").write_text(json.dumps({"v": 1, "month": str(month), "order": about, "names": net["names"], "middle": rounded(net["middle"]), "size": rounded(net["size"]),
                                                 "nets": [[rounded(a) for a in w] for w in net["nets"]]}) + "\n")


def load(archive: Archive, day: date) -> tuple[date, dict] | None:
    """The newest fits that were made for a month that had begun by a day."""
    import lightgbm
    there = [date.fromisoformat(p.name) for p in (archive.root / "models").glob("????-??-01") if date.fromisoformat(p.name) <= day]
    if not there:
        return None
    folder = archive.root / "models" / f"{max(there)}"
    fits = {name: np.array(json.loads((folder / f"{name}.json").read_text())["fit"], dtype=float) for name in ("line", "rain")}
    fits |= {name: lightgbm.Booster(model_file=folder / f"{name}.txt") for name in ("trees", "rain-trees", "grove") if (folder / f"{name}.txt").exists()}
    if (path := folder / "net.json").exists():
        net = json.loads(path.read_text())
        fits["net"] = {"names": net["names"], "middle": np.array(net["middle"]), "size": np.array(net["size"]), "nets": [[np.array(a, dtype=np.float32) for a in w] for w in net["nets"]]}
    return max(there), fits


def apply(t: Table, month: date, fits: dict, runs: range) -> dict[str, np.ndarray]:
    """What our corrections say for some runs, all of one month's fits. Also writes ours and its band into the table."""
    rows = slice(runs.start, runs.stop)
    out = {"line": correct.line(t, fits["line"], rows), "running": correct.running(t)[:, rows],
           "ours": correct.ours(t, correct.tree_inputs(t), fits["trees"], rows)}
    out = {name: np.round(a, 2) for name, a in out.items()}
    t.ours[:, rows] = out["ours"]
    correct.half_band(t, t.ours, t.half, runs)
    rain = {"usual": np.where(RAINY[:, None, None], correct.usual(t, t.index(month), rows), np.nan), "ours": correct.rain_ours(t, fits["rain"], rows),
            "trees": correct.rain_trees(t, correct.rain_tree_inputs(t), fits["rain-trees"], rows)}
    return out | {"half_band": t.half[:, rows]} | {f"rain_{name}": np.round(a, 4) for name, a in rain.items()}


def apply_larger(t: Table, told: clever.Told, fits: dict, runs: range) -> dict[str, np.ndarray]:
    """What our larger models say for some runs, all of one month's fits. Also writes them and the band into the table."""
    rows = slice(runs.start, runs.stop)
    out = {name: np.round(a, 2) for name, a in larger.say(t, told, fits["grove"], fits["net"], rows).items()}
    for i, name in enumerate(LARGER):
        t.larger[:, rows, ..., i] = out[name]
    correct.half_band(t, t.larger[..., -1], t.team_half, runs)
    return out | {"team_half": t.team_half[:, rows]}


def replay(t: Table, first: date, say=lambda text: None) -> tuple[dict[str, np.ndarray], date, dict]:
    """Our corrections for every run since a month, each month with a fit of its own. Also the last month and its fits."""
    for a in (t.ours, t.half, t.larger, t.team_half):
        a[:] = np.nan
    starts, parts, told = months(first, t.day(t.runs - 1)), [], clever.told(t)
    for n, month in enumerate(starts):
        end = t.index(starts[n + 1]) if n + 1 < len(starts) else t.runs
        fits, runs = fit(t, month, told), range(t.index(month), end)
        parts.append(apply(t, month, fits, runs) | apply_larger(t, told, fits, runs))
        say(f"{month:%B %Y} is replayed")
    return {name: np.concatenate([p[name] for p in parts], axis=1) for name in parts[0]}, starts[-1], fits


def write_history(folder: Path, first: date, got: dict[str, np.ndarray]) -> None:
    """The replayed corrections as two tables, one row a forecast."""
    runs = pd.date_range(first, periods=got["ours"].shape[1])
    n, r, lead, slot = (i.ravel() for i in np.indices(got["ours"].shape))
    ids = np.array([p.id for p in PLACES])
    warm = pd.DataFrame({"run": runs[r], "id": ids[n], "lead": (lead + 1).astype("int8"), "slot": np.array(SLOTS)[slot],
                         **{name: got[name].ravel().astype("float32") for name in ("line", "running", "ours", "half_band", *LARGER, "team_half")}})
    warm.dropna(subset=["line", "running", "ours", "team"], how="all").to_parquet(folder / "corrections.parquet", index=False, compression="zstd")
    n, r, lead = (i.ravel() for i in np.indices(got["rain_ours"].shape))
    wet = pd.DataFrame({"run": runs[r], "id": ids[n], "lead": (lead + 1).astype("int8"),
                        **{name: got[f"rain_{name}"].ravel().astype("float32") for name in ("usual", "ours", "trees")}})
    wet.dropna(subset=["usual", "ours", "trees"], how="all").to_parquet(folder / "rain-corrections.parquet", index=False, compression="zstd")


def main() -> int:
    ask = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ask.add_argument("--archive", type=Path, required=True, help="a checkout of the archive's branch")
    ask.add_argument("--replay", action="store_true", help="also work out what the corrections would have said since June 2025")
    ask.add_argument("--push", action="store_true", help="commit what is made, and send it")
    asked = ask.parse_args()
    archive = Archive(asked.archive, asked.push)
    if asked.replay:
        last = date.fromisoformat(json.loads((archive.root / "history" / "about.json").read_text())["last_run"])
        # Runs that were saved live, before there were corrections, get replayed ones here. Their files stay as they are.
        last = max([last, *(day for day in archive.all("runs") if archive.read("runs", day)["models"] is None)])
        got, month, fits = replay(table.read(archive, last), REPLAY_FROM, lambda text: print(text, flush=True))
        write_history(archive.root / "history", REPLAY_FROM, got)
    else:
        month = datetime.now(timezone.utc).date().replace(day=1)
        if (archive.root / "models" / f"{month}").exists():
            print(f"The fits for {month:%B %Y} are there")
            return 0
        fits = fit(table.read(archive, month), month)
    if not (archive.root / "models" / f"{month}").exists():
        save(archive, month, fits)
    archive.commit(f"The corrections for {month:%B %Y}")
    print(f"Saved the fits for {month:%B %Y}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
