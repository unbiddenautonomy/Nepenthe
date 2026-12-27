"""The watchdog: how old each source is, which runs were missed, and whether a forecaster has gone strange.

It fails the job, which makes GitHub send an email, in three cases only: no new run for 36 hours, a field in an unknown
unit, and a temperature that no city here has ever had. Everything else is a note.
"""
import json
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd

from .archive import Archive
from .places import PLACES

STALE = 36                # hours since the start of the newest run
ENOUGH_CITIES = 24        # of the 27 live ones, that a normal day should grade
WEEK = 7                  # graded days
FEWEST_WEEKS = 20         # past weeks of a season, before a week can be called strange
SEASONS = {12: "winter", 1: "winter", 2: "winter", 3: "summer", 4: "summer", 5: "summer",
           6: "monsoon", 7: "monsoon", 8: "monsoon", 9: "monsoon", 10: "autumn", 11: "autumn"}
LIVE = [n for n, p in enumerate(PLACES) if p.live]


def outcomes(archive: Archive) -> pd.DataFrame:
    """One row a day and city: am, pm and rain, from the history and the day files."""
    rows = [{"day": pd.Timestamp(day), "id": p.id, **{k: data[k][n] for k in ("am", "pm", "rain")}}
            for day in archive.all("days") for data in [archive.read("days", day)] for n, p in enumerate(PLACES)]
    files = pd.DataFrame(rows, columns=["day", "id", "am", "pm", "rain"]).astype({"day": "datetime64[us]", "am": float, "pm": float, "rain": float})
    path = archive.root / "history" / "airports.parquet"
    if not path.exists():
        return files
    old, rain = pd.read_parquet(path), [p.id for p in PLACES if p.rain]
    old["rain"] = (old.wet.fillna(0) > 0).astype(float).where((old.hours >= 22) & old.id.isin(rain))
    return pd.concat([old[~old.day.isin(files.day)][files.columns], files], ignore_index=True)


def tomorrow(archive: Archive) -> pd.DataFrame:
    """One row a run, city and forecaster: what each said of the next day's am, pm and rain."""
    rows = []
    for run in archive.all("runs"):
        data = archive.read("runs", run)
        for name, rain in (("same", "same"), ("physics", None), ("ai", None), ("line", None), ("running", None), ("ours", None), ("ensemble", "ensemble")):
            for n, p in enumerate(PLACES):
                am, pm = (data[slot][name][n][0] if name in data[slot] else None for slot in ("am", "pm"))
                rows.append((pd.Timestamp(run), p.id, name, am, pm, data["rain"][rain][n][0] if rain else None))
    saved = pd.DataFrame(rows, columns=["run", "id", "name", "am", "pm", "rain"]).astype({"run": "datetime64[us]", "am": float, "pm": float, "rain": float})
    history = archive.root / "history"
    if not (history / "forecasts.parquet").exists():
        return saved
    f = pd.read_parquet(history / "forecasts.parquet", filters=[("param", "==", "2t"), ("step", "in", [24, 36]), ("model", "in", ["ifs", "aifs"])])
    f = f.pivot(index=["run", "id", "model"], columns="step", values="v").reset_index().rename(columns={24: "am", 36: "pm", "model": "name"})
    f["name"] = f["name"].map({"ifs": "physics", "aifs": "ai"})
    c = pd.read_parquet(history / "rain-chance.parquet", filters=[("lead", "==", 1)])
    c = c.assign(name="ensemble", rain=c.chance_over_1mm / 100)[["run", "id", "name", "rain"]]
    if not (history / "corrections.parquet").exists():
        return pd.concat([f, c, saved], ignore_index=True)
    g = pd.read_parquet(history / "corrections.parquet", filters=[("lead", "==", 1)])
    g = g.melt(["run", "id", "slot"], ["line", "running", "ours"], "name").pivot(index=["run", "id", "name"], columns="slot", values="value").reset_index()
    return pd.concat([f, c, g, saved], ignore_index=True)


def strange(archive: Archive) -> list[dict]:
    """Forecasters whose average miss over the last seven graded days is outside the middle 98% of their own past weeks in
    the same season. Tomorrow's temperatures in °C, and for the ensemble the Brier score of tomorrow's rain."""
    told, truth = tomorrow(archive), outcomes(archive)
    if told.empty or truth.empty:
        return []
    told["day"] = told.run + pd.Timedelta(days=1)
    both = told.merge(truth, on=["day", "id"], suffixes=("", "_true"))
    both = both[both.id.isin([PLACES[n].id for n in LIVE])]
    miss = pd.DataFrame({"am": (both.am - both.am_true).abs(), "pm": (both.pm - both.pm_true).abs()}).mean(axis=1)
    both["miss"] = miss.where(both["name"] != "ensemble", (both.rain - both.rain_true) ** 2)
    out = []
    for name, rows in both.dropna(subset=["miss"]).groupby("name"):
        weeks = rows.groupby("day").miss.mean().sort_index().rolling(WEEK).mean().dropna()
        if weeks.empty:
            continue
        season = weeks.index.month.map(SEASONS)
        past = weeks[(season == season[-1]) & (weeks.index <= weeks.index[-1] - pd.Timedelta(days=WEEK))]
        if len(past) < FEWEST_WEEKS:
            continue
        low, high = np.quantile(past, [0.01, 0.99])
        if not low <= weeks.iloc[-1] <= high:
            out.append({"name": name, "week_to": str(weeks.index[-1].date()), "miss": round(float(weeks.iloc[-1]), 3),
                        "usual": [round(float(low), 3), round(float(high), 3)]})
    return out


def versions(archive: Archive) -> dict[str, list[list]]:
    """Each date on which a model's version number changed, with the new number."""
    path, seen = archive.root / "history" / "runs.parquet", []
    if path.exists():
        seen = [(str(r.run.date()), r.model, int(r.version)) for r in pd.read_parquet(path).dropna(subset=["version"]).itertuples()]
    for run in archive.all("runs"):
        seen += [(str(run), model, s["version"]) for model, s in archive.read("runs", run)["sources"].items() if s["version"] is not None]
    out: dict[str, list[list]] = {"physics": [], "ai": []}
    for run, model, version in sorted(seen):
        if model in out and (not out[model] or out[model][-1][1] != version):
            out[model].append([run, version])
    return out


def missed(archive: Archive, now: datetime, first: date | None, days: int = 30) -> list[dict]:
    """Runs of the last days that were never saved, saved too late to count as live, or saved with parts missing."""
    out, today = [], now.date()
    for back in range(days, -1, -1):
        run = today - timedelta(days=back)
        if first is None or run < first or now - datetime(run.year, run.month, run.day, tzinfo=timezone.utc) < timedelta(hours=12):
            continue
        data = archive.read("runs", run)
        if data is None:
            out.append({"run": str(run), "what": "missing"})
        elif data["late"]:
            out.append({"run": str(run), "what": "late"})
        elif any(v is None for part in (data["am"], data["pm"]) for name in ("physics", "ai") for city in part[name] for v in city) \
                or any(v is None for city in data["rain"]["ensemble"] for v in city):
            out.append({"run": str(run), "what": "parts missing"})
    return out


def ledger(archive: Archive, now: datetime, since: date | None) -> dict | None:
    """What the live record has cost since its first run that was saved in time. A forecast saved late is no part of it."""
    if since is None:
        return None
    days, bets = (now.date() - since).days, 0
    lost = [m["what"] for m in missed(archive, now, since, days)]
    for day in archive.all("days"):
        bets += sum((archive.read("days", day).get("crowd") or {"n": []})["n"])
    spent = [row for day, row in archive.spent().items() if day >= str(since)]
    runs, minutes, megabytes = (round(sum(column)) for column in zip(*spent)) if spent else (0, 0, 0)
    return {"since": str(since), "days": days + 1, "missing": lost.count("missing"), "late": lost.count("late"), "runs": runs, "minutes": minutes, "megabytes": megabytes, "bets": bets, "dollars": 0}


def status(archive: Archive, now: datetime, notes: list[str], faults: list[str]) -> dict:
    about = archive.root / "history" / "about.json"
    ends = json.loads(about.read_text()) if about.exists() else {}
    runs, days = archive.all("runs"), archive.all("days")
    last_run = max([*runs[-1:], *([date.fromisoformat(ends["last_run"])] if ends else [])], default=None)
    first = date.fromisoformat(ends["last_run"]) + timedelta(days=1) if ends else runs[0] if runs else None
    files = {d: archive.read("days", d) for d in days[-30:]}
    final = [d for d in days if (files.get(d) or archive.read("days", d))["state"] == "final"]
    last_final = max([*final[-1:], *([date.fromisoformat(ends["last_day"])] if ends else [])], default=None)
    hours = lambda day: None if day is None else round((now - datetime(day.year, day.month, day.day, tzinfo=timezone.utc)) / timedelta(hours=1), 1)
    notes, faults = list(notes), list(faults)
    if last_run is None or hours(last_run) > STALE:
        faults.append(f"No new run for {STALE} hours. The newest is {last_run}")
    if days:
        newest = files[days[-1]]
        graded = sum(newest["am"][n] is not None and newest["pm"][n] is not None for n in LIVE)
        if graded < ENOUGH_CITIES:
            notes.append(f"Only {graded} of the {len(LIVE)} live cities have both readings on {days[-1]}")
    odd, since = strange(archive), next((r for r in runs if not archive.read("runs", r)["late"]), None)
    notes += [f"{o['name']} missed by {o['miss']} in the week to {o['week_to']}. Its usual range for the season is {o['usual'][0]} to {o['usual'][1]}" for o in odd]
    return {"v": 1, "updated": f"{now:%Y-%m-%dT%H:%M:%SZ}",
            "newest": {"run": str(last_run) if last_run else None, "run_hours": hours(last_run),
                       "graded": str(days[-1]) if days else ends.get("last_day"), "final": str(last_final) if last_final else None},
            "live_since": str(since) if since else None, "ledger": ledger(archive, now, since),
            "missed": missed(archive, now, first), "versions": versions(archive), "strange": odd, "notes": notes, "faults": faults}


def in_words(status: dict, done: list[str]) -> str:
    """The job's own summary, for the page that GitHub shows for a run."""
    def part(title: str, rows: list[str]) -> str:
        return f"### {title}\n\n" + "\n".join(f"- {r}" for r in rows) + "\n\n" if rows else ""
    new = status["newest"]
    return ("## Graded forecast\n\n"
            f"Newest run {new['run']}. Graded up to {new['graded']}, and finally up to {new['final']}.\n\n"
            + part("Faults", status["faults"]) + part("Done", done or ["Nothing was missing"])
            + part("Runs missed in the last 30 days", [f"{m['run']}: {m['what']}" for m in status["missed"]]) + part("Notes", status["notes"]))
