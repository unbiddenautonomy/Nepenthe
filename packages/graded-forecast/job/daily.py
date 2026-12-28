"""The daily job. One command that asks what the archive lacks, does it, and stops.

    python -m job.daily --archive ARCHIVE --site SITE --push

It behaves the same on any machine. Run twice, it changes nothing the second time, and each run mends what earlier ones
missed over the last ten days. It fails, so that GitHub sends an email, for what `watch.py` calls a fault, and when a
part of it breaks.
"""
import argparse
import json
import os
import sys
import traceback
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pyarrow.parquet as parquet

from . import airports, clever, correct, grib, monthly, pack, rivals, sources, store, table, watch, wide
from .airports import Outcome
from .archive import Archive
from .places import PLACES
from .sources import Refused

LEADS = range(1, 6)
SLOTS = {"am": 0, "pm": 12}
COLDEST, HOTTEST = -30, 55              # °C. Nothing outside this has been read at these cities, so it is a mistake
PUBLISHED = timedelta(hours=6)          # a run is not looked for before this age. The first files come after about 6 hours
WAIT_FOR_ALL = timedelta(hours=12)      # until this age a run with a part missing is left for the next look
RIVALS_OUT = timedelta(hours=9)         # and the other weather models not before this one
OFFICE_LAG = timedelta(days=4)          # how far behind the weather office's readings are, which come from station files only
SETTLED = timedelta(days=8)             # after this a day is final even if a few stations have stopped sending
ENOUGH = 24                             # of the thirty stations, for that
LIVE_KEEPS = timedelta(days=29)         # the live service goes back thirty days


def midnight(day: date) -> datetime:
    return datetime(day.year, day.month, day.day, tzinfo=timezone.utc)


def stamp(moment: datetime) -> str:
    return f"{moment:%Y-%m-%dT%H:%M:%SZ}"


@dataclass
class World:
    """Everything outside the archive, so that a test can put a small one in its place."""
    now: Callable[[], datetime] = lambda: datetime.now(timezone.utc)
    hosts: list[sources.Host] = field(default_factory=lambda: [sources.google(patience=240), sources.amazon()])
    noaa: sources.Host = field(default_factory=airports.noaa)
    live: Callable = airports.live
    crowd: Callable = sources.crowd
    rivals: dict[str, sources.Host] = field(default_factory=rivals.hosts)


@dataclass
class Log:
    """What a run of the job did. `faults` fail it. `notes` are only said."""
    done: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    faults: list[str] = field(default_factory=list)

    def say(self, kind: str, text: str) -> None:
        getattr(self, kind).append(text)
        print(f"{kind[:-1] if kind != 'done' else kind}: {text}", flush=True)


# --- What the airports had said by now --------------------------------------------------------------------------------
class Known:
    """Outcomes from this run's live reports, the archive's day files and the history, in that order."""

    def __init__(self, archive: Archive, live: dict[str, dict[date, Outcome]]):
        self.archive, self.live, self.files, self._history = archive, live, {}, None

    def history(self) -> dict[tuple[str, date], Outcome]:
        if self._history is None:
            path = self.archive.root / "history" / "airports.parquet"
            rows = parquet.read_table(path).to_pylist() if path.exists() else []
            self._history = {(r["id"], r["day"].date()): Outcome(r["am"], r["pm"], int(r["hours"]), r["wet"] or 0) for r in rows}
        return self._history

    def value(self, n: int, what: str, day: date) -> float | None:
        place, got = PLACES[n], self.live.get(PLACES[n].id, {}).get(day)
        if day not in self.files:
            self.files[day] = self.archive.read("days", day)
        if self.files[day]:
            return self.files[day][what][n]
        got = got or self.history().get((place.id, day))
        if got is None:
            return None
        return got.rained(place) if what == "rain" else getattr(got, what)

    def last(self, n: int, what: str, run: date) -> float | None:
        """The last outcome that was known when a run came out: a morning's up to that day, an evening's or a day's rain up
        to the day before, and a weather office's city some four days earlier. A reading more than two days older than that is
        no longer yesterday's, and there is none. A weather office's may be a week older, because its files come in batches."""
        until = run if what == "am" else run - timedelta(days=1)
        if not PLACES[n].live:
            until = min(until, run - OFFICE_LAG)
        for back in range(3 if PLACES[n].live else 7):
            value = self.value(n, what, until - timedelta(days=back))
            if value is not None:
                return value
        return None


# --- A run ------------------------------------------------------------------------------------------------------------
def rounded(value: float | None, places: int = 2) -> float | None:
    return None if value is None else round(value, places) + 0.0    # + 0.0 turns -0.0 into 0.0


def read_model(world: World, model: str, day: date, log: Log) -> tuple[dict | None, dict[str, list], bool]:
    """A model's own numbers for one run: where they came from, thirty values for each field, and whether all are there."""
    found, notes = sources.fetch(world.hosts, model, day)
    for note in notes:
        log.say("notes", note)
    if found is None:
        return None, {}, False
    fields, versions, whole = {}, set(), not found.missing
    for (param, step), message in found.messages.items():
        try:
            got = grib.decode(message, param, step, f"{day:%Y%m%d}", 12 if model == "analysis_pm" else 0)
        except (grib.UnknownUnit, grib.WrongMessage) as error:
            log.say("faults", f"{model}, run of {day}: {error}")
            whole = False
            continue
        versions.add(got.version)
        values = got.values
        if param == "2t":
            for place, v in zip(PLACES, values):
                if v is not None and not COLDEST <= v <= HOTTEST:
                    log.say("faults", f"{model} gives {v:.1f} °C at {place.name}, step {step} of the run of {day}")
            values = [v if v is not None and COLDEST <= v <= HOTTEST else None for v in values]
        fields[f"{param}:{step}"] = values
    if len(versions) > 1:
        log.say("notes", f"{model} mixes versions {sorted(versions)} in the run of {day}")
    return {"host": found.host, "version": max(versions, default=None)}, fields, whole


def by_city(series: list[list | None]) -> list[list]:
    """Five lists of thirty, one a day ahead, turned into thirty lists of five."""
    return [[None if s is None else s[n] for s in series] for n in range(len(PLACES))]


def build_run(world: World, known: Known, day: date, log: Log) -> tuple[dict | None, bool]:
    """The run's file, without the time it was saved, and whether every field is there. None when no host has any of it."""
    source, field_of, whole = {}, {}, True
    for model in ("physics", "ai", "ensemble"):
        source[model], field_of[model], all_there = read_model(world, model, day, log)
        whole &= all_there
    if not any(field_of.values()):
        return None, False
    data = {"v": 1, "run": str(day), "saved_at": None, "late": None, "sources": {m: s for m, s in source.items() if s}, "models": None}
    for slot, hour in SLOTS.items():
        same = [known.last(n, slot, day) for n in range(len(PLACES))]
        data[slot] = {"same": [[rounded(v)] * len(LEADS) for v in same]}
        for model in ("physics", "ai"):
            steps = [field_of[model].get(f"2t:{24 * lead + hour}") for lead in LEADS]
            data[slot][model] = [[rounded(v) for v in city] for city in by_city(steps)]
    data["rain"] = {"same": [[known.last(n, "rain", day)] * len(LEADS) if p.rain else [None] * len(LEADS) for n, p in enumerate(PLACES)]}
    for model in ("physics", "ai"):
        total = [field_of[model].get(f"tp:{24 * lead}") for lead in range(1, 7)]
        # Rain is counted from the start of the run, so a day's rain is one total less the total a day before.
        a_day = [None if a is None or b is None else [None if x is None or y is None else max(0.0, y - x) for x, y in zip(a, b)]
                 for a, b in zip(total, total[1:])]
        data["rain"][f"{model}_mm"] = [[rounded(v) for v in city] for city in by_city(a_day)]
    chances = [field_of["ensemble"].get(f"tpg1:{24 * lead}-{24 * lead + 24}") for lead in LEADS]
    data["rain"]["ensemble"] = [[rounded(v, 4) for v in city] for city in by_city(chances)]
    return data, whole


def as_known(archive: Archive, known: Known, day: date) -> table.Table:
    """The archive as arrays up to one run, with the reports that this run of the job has read and no day file holds yet."""
    t = table.read(archive, day)
    for back in range(10):
        for n in range(len(PLACES)):
            for into, what in ((t.truth[n, :, 0], "am"), (t.truth[n, :, 1], "pm"), (t.wet[n], "rain")):
                if (value := known.value(n, what, day - timedelta(days=back))) is not None:
                    into[t.index(day) - back] = value
    return t


def add_corrections(archive: Archive, known: Known, day: date, data: dict) -> None:
    """Our corrections, put into a run's file before it is saved. They come from the newest month's fits, and from what was
    known when the run came out. Without any fits the file has only the models' own numbers."""
    found = monthly.load(archive, day)
    if found is None:
        return
    month, fits = found
    t = as_known(archive, known, day)
    table.add_run(t, day, data)
    run = t.index(day)
    got = {name: a[:, 0] for name, a in monthly.apply(t, month, fits, range(run, run + 1)).items()}
    for s, slot in enumerate(SLOTS):
        data[slot] |= {name: monthly.plain(got[name][..., s], 2) for name in ("line", "running", "ours", "half_band")}
    rain = data["rain"]
    data["rain"] = {"same": rain["same"], "usual": monthly.plain(got["rain_usual"], 4), "physics_mm": rain["physics_mm"], "ai_mm": rain["ai_mm"],
                    "ensemble": rain["ensemble"], "ours": monthly.plain(got["rain_ours"], 4), "trees": monthly.plain(got["rain_trees"], 4)}
    # The models' recent misses are the one part of what the trees were told that is nowhere else in the archive.
    told = correct.tree_inputs(t)[:, run]
    for s, slot in enumerate(SLOTS):
        data[f"recent_{slot}"] = {name: monthly.plain(told[:, :, s, correct.NAMES.index(name)], 3) for name in correct.RECENT}
    data["models"] = str(month)


def save_runs(world: World, archive: Archive, known: Known, days: list[date], log: Log) -> None:
    for day in days:
        age = world.now() - midnight(day)
        if archive.has("runs", day) or age < PUBLISHED:
            continue
        data, whole = build_run(world, known, day, log)
        if data is None:
            log.say("notes", f"The run of {day} is on no host")
            continue
        if not whole and age < WAIT_FOR_ALL:
            log.say("notes", f"The run of {day} is not all there yet. The next look will save it")
            continue
        part(log, f"Correcting the run of {day}", lambda: add_corrections(archive, known, day, data))
        saved = world.now()
        data["saved_at"], data["late"] = stamp(saved), saved >= midnight(day + timedelta(days=1))
        archive.save_run(day, data)
        archive.commit(f"Run of {day}{', late' if data['late'] else ''}")
        log.say("done", f"Saved the run of {day}{', late' if data['late'] else ''}{'' if whole else ', with parts missing'}")


def save_rivals(world: World, archive: Archive, known: Known, days: list[date], log: Log) -> None:
    """The other five weather models, and what our larger models make of all seven. They are out some hours after ECMWF's own
    files, so they have a file of their own, which is saved in time when that is before the first hour that is graded."""
    for day in days:
        age = world.now() - midnight(day)
        if archive.has("rivals", day) or not archive.has("runs", day) or age < RIVALS_OUT:
            continue
        got = {}
        for name in rivals.RIVALS:
            try:
                got[name] = rivals.read(world.rivals, name, day)
            except (Refused, rivals.Broken) as error:
                log.say("notes", f"{name}, run of {day}: {error}")
                got[name] = None
            except (rivals.Unlike, grib.UnknownUnit, grib.WrongMessage) as error:
                log.say("faults", f"{name}, run of {day}: {error}")
                got[name] = None
        lacks = [name for name, steps in got.items() if steps is None]
        if len(lacks) == len(got) or (lacks and age < WAIT_FOR_ALL):
            log.say("notes", f"The run of {day} still lacks {', '.join(lacks)}")
            continue
        slots = {name: rivals.by_slot(steps) for name, steps in got.items() if steps}
        hole = [[None] * len(LEADS) for _ in PLACES]
        data = {"v": 1, "run": str(day), "saved_at": None, "late": None, "models": None, **{slot: {name: slots[name][slot] if name in slots else hole for name in got} for slot in SLOTS}}
        part(log, f"Our larger models for the run of {day}", lambda: add_larger(archive, known, day, data))
        saved = world.now()
        data["saved_at"], data["late"] = stamp(saved), saved >= midnight(day + timedelta(days=1))
        archive.save_run(day, data, "rivals")
        archive.commit(f"The other weather models for the run of {day}{', late' if data['late'] else ''}")
        log.say("done", f"Saved the other weather models for the run of {day}{', late' if data['late'] else ''}{', without ' + ', '.join(lacks) if lacks else ''}")


def add_larger(archive: Archive, known: Known, day: date, data: dict) -> None:
    """What our larger models say, put into the file before it is saved."""
    found = monthly.load(archive, day)
    if found is None or "grove" not in found[1] or "net" not in found[1]:
        return
    t = as_known(archive, known, day)
    table.add_rivals(t, day, data)
    run = t.index(day)
    told = clever.told(t, run)
    got = monthly.apply_larger(t, told, found[1], range(run, run + 1))
    for s, slot in enumerate(SLOTS):
        # As with our trees, what was known of the airports is the one part that nothing else in the archive has.
        data[f"told_{slot}"] = {name: monthly.plain(told.x[:, run, :, s, told.names.index(name)], 3) for name in clever.FROM_READINGS}
        data[slot] |= {name if name != "team_half" else "half_band": monthly.plain(a[:, 0, :, s], 2) for name, a in got.items()}
    data["models"] = str(found[0])


# --- A day ------------------------------------------------------------------------------------------------------------
@dataclass
class Settled:
    """What NOAA's station files say, and the last whole day that each city's file covers."""
    outcomes: dict[str, dict[date, Outcome]] = field(default_factory=dict)
    until: dict[str, date] = field(default_factory=dict)

    def covers(self, place_id: str, day: date) -> bool:
        return place_id in self.until and self.until[place_id] >= day


def believable(place_id: str, got: dict[date, Outcome], log: Log) -> dict[date, Outcome]:
    """The outcomes without any temperature that no city here has had. Each one is a fault."""
    out = {}
    for day, o in got.items():
        for what in SLOTS:
            value = getattr(o, what)
            if value is not None and not COLDEST <= value <= HOTTEST:
                log.say("faults", f"{place_id} reported {value} °C on {day}, {what}")
                o = replace(o, **{what: None})
        out[day] = o
    return out


def read_stations(world: World, waiting: list[date], log: Log) -> Settled:
    """The station files, for the days that wait for them. The first city's file is read alone to begin with, because the
    files are all renewed together, every few days, and are 21 MB."""
    settled = Settled()
    if not waiting:
        return settled
    # The files are cut in the middle of a day, so a day is covered only when its file has a row from a later day.
    years = sorted({(d + timedelta(days=n)).year for d in waiting for n in (-1, 0, 1)})
    for place in PLACES:
        try:
            files = [airports.station_rows(world.noaa, place, year) for year in years]
        except Refused as error:
            log.say("notes", str(error))
            continue
        rows = [row for file in files for row in file or []]
        if rows:
            settled.until[place.id] = max(airports.moment(row) for row in rows).date() - timedelta(days=1)
            near = [row for row in rows if airports.moment(row) >= midnight(waiting[0]) - timedelta(days=1)]
            settled.outcomes[place.id] = believable(place.id, airports.outcomes(airports.from_station(near, place), waiting), log)
        if place is PLACES[0] and not settled.covers(place.id, waiting[0]) and world.now() - midnight(waiting[0]) < SETTLED:
            break
    return settled


def read_live(world: World, since: datetime, log: Log) -> dict[str, dict[date, Outcome]] | None:
    now = world.now()
    days = [(since + timedelta(minutes=30)).date() + timedelta(days=n) for n in range((now - since).days + 2)]
    try:
        reports = world.live(PLACES, since)
    except Refused as error:
        log.say("notes", str(error))
        return None
    return {place: believable(place, airports.outcomes(got, days), log) for place, got in reports.items()}


def build_day(day: date, before: dict | None, settled: Settled, live: dict[str, dict[date, Outcome]] | None, analysis: dict, now: datetime, crowd: dict | None = None) -> dict | None:
    """The day's file as it can be written now, or None when there is nothing better to write than what is there."""
    covered = [settled.covers(p.id, day) for p in PLACES]
    final = all(covered) or (now - midnight(day) >= SETTLED and sum(covered) >= ENOUGH)
    if not final and (before or live is None):
        return None
    out = {"am": [], "pm": [], "rain": [], "hours": [], "by": []}
    moved = []
    for n, place in enumerate(PLACES):
        early = {k: before[k][n] for k in out} if before else {"am": None, "pm": None, "rain": None, "hours": None, "by": None}
        got = (live or {}).get(place.id, {}).get(day)
        if not before and got:
            early = {"am": got.am, "pm": got.pm, "rain": got.rained(place), "hours": got.hours, "by": "live" if got.hours else None}
        row = early
        if covered[n]:
            o = settled.outcomes[place.id][day]
            row = {"am": o.am, "pm": o.pm, "rain": o.rained(place), "hours": o.hours, "by": "station"}
            for what in ("am", "pm", "rain"):
                a, b = early[what], row[what]
                if b is None:
                    row[what] = a    # the station file now and then lacks a report that the live service had
                elif a is not None and abs(a - b) > (0 if what == "rain" else 1):
                    moved.append([place.id, what, a, b])
        for key in out:
            out[key].append(rounded(row[key]) if key in ("am", "pm") else row[key])
    return {"v": 1, "day": str(day), "state": "final" if final else "early", "graded_at": stamp(now),
            "am": out["am"], "pm": out["pm"], "analysis_am": analysis["analysis_am"], "analysis_pm": analysis["analysis_pm"],
            "rain": out["rain"], "hours": out["hours"], "crowd": crowd, "by": out["by"], "moved": moved}


def read_analysis(world: World, day: date, before: dict | None, log: Log) -> dict[str, list]:
    """ECMWF's own analysis at the two graded hours. What an earlier grade already holds is kept."""
    out = {}
    for name in ("analysis_am", "analysis_pm"):
        if before and any(v is not None for v in before[name]):
            out[name] = before[name]
            continue
        _, fields, _ = read_model(world, name, day, log)
        out[name] = [rounded(v) for v in fields.get("2t:0", [None] * len(PLACES))]
    return out


def ask_crowd(world: World, day: date, before: dict | None, log: Log) -> dict | None:
    """What the site's visitors bet on the day. It closed before the day began, so what an earlier grade holds is kept."""
    if before and before.get("crowd"):
        return before["crowd"]
    try:
        return world.crowd(day)
    except Refused as error:
        log.say("notes", str(error))
        return None


def save_days(world: World, archive: Archive, settled: Settled, live, live_since: datetime, days: list[date], log: Log) -> None:
    for day in days:
        before = archive.read("days", day)
        if before and before["state"] == "final":
            continue
        reaches = live is not None and live_since <= midnight(day) - timedelta(minutes=30)
        now = world.now()
        if build_day(day, before, settled, live if reaches else None, {"analysis_am": None, "analysis_pm": None}, now) is None:
            continue
        data = build_day(day, before, settled, live if reaches else None, read_analysis(world, day, before, log), now, ask_crowd(world, day, before, log))
        archive.save_day(day, data)
        archive.commit(f"{day}, {data['state']} grade")
        graded = sum(a is not None and b is not None for a, b in zip(data["am"], data["pm"]))
        log.say("done", f"Graded {day}, {data['state']}: both temperatures in {graded} cities")
        for place, what, a, b in data["moved"]:
            log.say("notes", f"{place} on {day}: the live reports said {what} {a}, and the station file says {b}")


# --- All of it --------------------------------------------------------------------------------------------------------
def part(log: Log, name: str, work: Callable, otherwise=None):
    """One part of the job. When it breaks in a way nobody foresaw, that is a fault, and the other parts still run."""
    try:
        return work()
    except Exception as error:
        traceback.print_exc()
        log.say("faults", f"{name} broke. {type(error).__name__}: {error}")
        return otherwise


def run(archive: Archive, site: Path, world: World, look_back: int = 10) -> Log:
    log, now = Log(), world.now()
    today, yesterday = now.date(), now.date() - timedelta(days=1)
    about = archive.root / "history" / "about.json"
    ends = json.loads(about.read_text()) if about.exists() else {}
    start = today - timedelta(days=look_back)

    first_time = not archive.all("runs")

    def since(name: str) -> date:
        """The first day that the job answers for: within the days it looks back, and after the history. The very first
        time it goes back to where the history ends, however long ago that is."""
        if name not in ends:
            return start
        after = date.fromisoformat(ends[name]) + timedelta(days=1)
        return after if first_time else max(start, after)

    run_days = [since("last_run") + timedelta(days=n) for n in range((today - since("last_run")).days + 1)]
    graded = [d for d in archive.all("days") if archive.read("days", d)["state"] == "early"]
    missing = [d for n in range((yesterday - since("last_day")).days + 1) if not archive.has("days", d := since("last_day") + timedelta(days=n))]
    open_days = sorted({*graded, *missing})

    # The forecasts come first, because only they are against the clock. The station files can always be read again.
    live_since = max(now - LIVE_KEEPS, min([now - timedelta(hours=36), *(midnight(d) - timedelta(minutes=30) for d in missing)]))
    live = part(log, "Reading the live reports", lambda: read_live(world, live_since, log))
    part(log, "Saving the runs", lambda: save_runs(world, archive, Known(archive, live or {}), run_days, log))
    part(log, "Saving the other weather models", lambda: save_rivals(world, archive, Known(archive, live or {}), run_days, log))
    settled = part(log, "Reading the station files", lambda: read_stations(world, open_days, log), Settled())
    part(log, "Grading the days", lambda: save_days(world, archive, settled, live, live_since, open_days, log))

    part(log, "Packing the page's files", lambda: pack.pack(archive, site, world.now()))
    part(log, "Packing our models", lambda: pack.pack_models(archive, site))
    status = watch.status(archive, world.now(), log.notes, log.faults)
    for fault in status["faults"][len(log.faults):]:
        log.say("faults", fault)
    pack.write(site / "status.json", status)
    return log


def keep_snapshot(archive: Archive, site: Path, branch: str, now: datetime, log: Log, make: Callable[[date, Path], bool] = wide.make) -> None:
    """Once a week, for the site's build. The whole forecast goes with it, so it waits for a run that is all out, and for a day
    on which nothing broke."""
    runs = archive.all("runs")
    if runs and not log.faults and archive.snapshot_due(branch, now) and make(runs[-1], site):
        archive.snapshot(site, branch, now)
        log.say("done", f"Put the page's files on {branch}")


def main() -> int:
    ask = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ask.add_argument("--archive", type=Path, required=True, help="a checkout of the archive's branch")
    ask.add_argument("--site", type=Path, required=True, help="where the small files that the page reads go")
    ask.add_argument("--days", type=int, default=10, help="how many days back to look for what is missing")
    ask.add_argument("--push", action="store_true", help="commit each file as it is saved, and send it at once")
    ask.add_argument("--snapshot", metavar="BRANCH", help="once a week, also put the page's files on this branch, for the site's build")
    asked = ask.parse_args()
    world = World()
    archive = Archive(asked.archive, asked.push)
    log = run(archive, asked.site, world, asked.days)
    if asked.snapshot:
        part(log, "Keeping a snapshot of the page's files", lambda: keep_snapshot(archive, asked.site, asked.snapshot, world.now(), log))
    if there := store.from_environment():
        part(log, "Filling the site's store", lambda: log.say("done", store.fill(there, archive, asked.site)))
    if asked.push:
        began, read = float(os.environ.get("BEGAN") or world.now().timestamp()), sum(h.bytes for h in (*world.hosts, world.noaa, *world.rivals.values())) + wide.bytes_read
        part(log, "Writing down what the job used", lambda: archive.spend(world.now().date(), (world.now().timestamp() - began) / 60, read / 1e6))
    for host in (*world.hosts, world.noaa, *world.rivals.values()):
        print(f"{host.name}: {host.reads} reads, {host.bytes / 1e6:.1f} MB, {host.refusals} refusals")
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        Path(summary).open("a").write(watch.in_words(json.loads((asked.site / "status.json").read_text()), log.done))
    return 1 if log.faults else 0


if __name__ == "__main__":
    sys.exit(main())
