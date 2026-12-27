"""The history, once: every midnight-UTC run since 1 March 2024, and what the airports then reported.

    python -m job.backfill --to 2026-12-27 --cache /tmp/graded --into ARCHIVE

Google is read first, eight things at a time in all. What it lacks of the AI model comes from a spare copy, and what is
still missing is asked of Amazon, one thing at a time. Each run is kept in the cache as it arrives, so the command can be
stopped and started again. It needs requirements-backfill.txt.
"""
import argparse
import json
from concurrent.futures import ProcessPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

from . import airports, grib, sources, spare
from .places import PLACES

FIRST = date(2024, 3, 1)
# The names of the models in the history's `model` column, which are ECMWF's own folder names, and its field names.
IN_HISTORY = {"physics": "ifs", "ai": "aifs", "analysis_am": "ifs", "analysis_pm": "an12"}


def read_run(day: date, hosts: list[sources.Host], models: list[str]) -> dict:
    """The models' values for one run, with where each came from."""
    out = {}
    for model in models:
        found, notes = sources.fetch(hosts, model, day)
        if found is None:
            out[model] = {"notes": notes}
            continue
        fields = {f"{param}:{step}": grib.decode(message, param, step, f"{day:%Y%m%d}", 12 if model == "analysis_pm" else 0)
                  for (param, step), message in found.messages.items()}
        out[model] = {"host": found.host, "notes": notes,
                      "version": sorted({f.version for f in fields.values()}), "units": sorted({f.units for f in fields.values()}),
                      "values": {key: f.values for key, f in fields.items()}}
    return out


def whole(kept: dict, model: str) -> bool:
    return len(kept.get(model, {}).get("values", {})) == len(sources.WANTED[model])


def fill(job: tuple[date, str, str, int]) -> tuple[date, list[str]]:
    """Reads what the cache lacks of one run, and says which models it still lacks."""
    day, cache, host, at_once = job
    file = Path(cache) / f"{day}.json"
    kept = json.loads(file.read_text()) if file.exists() else {}
    lacking = [m for m in sources.WANTED if not whole(kept, m)]
    if lacking:
        hosts = [sources.google(at_once) if host == "google" else sources.amazon()]
        for model, new in read_run(day, hosts, lacking).items():
            if len(new.get("values", {})) >= len(kept.get(model, {}).get("values", {})):
                kept[model] = new | {"notes": kept.get(model, {}).get("notes", []) + new["notes"]}
        part = file.with_suffix(".part")
        part.write_text(json.dumps(kept))
        part.rename(file)
    return day, [m for m in sources.WANTED if not whole(kept, m)]


def read_all(days: list[date], cache: Path, processes: int = 4) -> dict[date, list[str]]:
    """Fills the cache. Returns the runs that no host has in full, with the models that are missing."""
    cache.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(processes) as pool:
        lacking = {}
        for n, (day, models) in enumerate(pool.map(fill, [(d, str(cache), "google", 8 // processes) for d in days]), 1):
            if models:
                lacking[day] = models
            if n % 100 == 0:
                print(f"{n} of {len(days)} runs read from Google", flush=True)
    print(f"Google lacks part of {len(lacking)} runs", flush=True)
    copy = spare.open_copy() if any("ai" in models and day >= spare.FIRST for day, models in lacking.items()) else None
    still = {}
    for day, models in lacking.items():
        if "ai" in models and day >= spare.FIRST and (values := spare.read(copy, day)):
            file = cache / f"{day}.json"
            kept = json.loads(file.read_text())
            kept["ai"] = {"host": "dynamical", "notes": kept.get("ai", {}).get("notes", []), "version": [], "units": [], "values": values}
            file.write_text(json.dumps(kept))
        _, models = fill((day, str(cache), "amazon", 1))
        if models:
            still[day] = models
        print(day, "still lacks" if models else "filled", *models, flush=True)
    return still


def write_forecasts(days: list[date], cache: Path, into: Path) -> list[str]:
    """The three forecast tables, from the cache. Returns the runs that lack something, in words."""
    fields, chances, runs, lacking = [], [], [], []
    ids = [p.id for p in PLACES]
    for day in days:
        kept, run = json.loads((cache / f"{day}.json").read_text()), pd.Timestamp(day)
        for model in sources.WANTED:
            got = kept.get(model, {})
            values = got.get("values", {})
            if not whole(kept, model):
                lacking.append(f"{day} {model}: {len(sources.WANTED[model]) - len(values)} of {len(sources.WANTED[model])} fields on no host")
            if not values:
                continue
            runs.append((run, model, got["host"], max(got["version"], default=None)))
            for key, series in values.items():
                param, step = key.split(":")
                if model == "ensemble":
                    chances += [(run, i, int(step.split("-")[0]) // 24, v * 100) for i, v in zip(ids, series) if v is not None]
                else:
                    fields += [(run, i, IN_HISTORY[model], param, int(step), v) for i, v in zip(ids, series) if v is not None]
    into.mkdir(parents=True, exist_ok=True)
    f = pd.DataFrame(fields, columns=["run", "id", "model", "param", "step", "v"])
    odd = f[(f.param == "2t") & ~f.v.between(-30, 55)]
    if len(odd):
        raise SystemExit(f"Temperatures that no city here has had:\n{odd.head()}")
    f.astype({"step": "int16", "v": "float32"}).round({"v": 3}).to_parquet(into / "forecasts.parquet", index=False, compression="zstd")
    pd.DataFrame(chances, columns=["run", "id", "lead", "chance_over_1mm"]).astype({"lead": "int8", "chance_over_1mm": "float32"}).round(
        {"chance_over_1mm": 2}).to_parquet(into / "rain-chance.parquet", index=False, compression="zstd")
    pd.DataFrame(runs, columns=["run", "model", "host", "version"]).astype({"version": "Int16"}).to_parquet(into / "runs.parquet", index=False, compression="zstd")
    return lacking


def read_airport(job: tuple[int, date]) -> tuple[pd.DataFrame, date]:
    """One city's outcomes from its station files, and the last day that they cover whole."""
    n, end = job
    place, host = PLACES[n], airports.noaa()
    rows = [row for year in range(FIRST.year, end.year + 1) for row in airports.station_rows(host, place, year) or []]
    until = min(end, max(airports.moment(row) for row in rows).date() - timedelta(days=1))
    got = airports.outcomes(airports.from_station(rows, place), [FIRST + timedelta(days=d) for d in range((until - FIRST).days + 1)])
    # Only an airport report says in words whether it rained, so a city that counts the weather office's has no `wet`.
    wet = lambda o: o.wet if place.reports == "airport" else None
    return pd.DataFrame([(place.id, pd.Timestamp(d), o.am, o.pm, o.hours, wet(o)) for d, o in got.items()],
                        columns=["id", "day", "am", "pm", "hours", "wet"]), until


def write_airports(end: date, into: Path) -> date:
    """What the airports reported, up to the last day that every city's file covers whole."""
    with ProcessPoolExecutor(3) as pool:
        tables, until = zip(*pool.map(read_airport, [(n, end) for n in range(len(PLACES))]))
    last = min(until)
    table = pd.concat(tables, ignore_index=True)
    table[table.day <= pd.Timestamp(last)].astype({"am": "float32", "pm": "float32", "hours": "int8", "wet": "Int16"}).to_parquet(
        into / "airports.parquet", index=False, compression="zstd")
    return last


def main() -> None:
    ask = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ask.add_argument("--from", dest="first", type=date.fromisoformat, default=FIRST)
    ask.add_argument("--to", type=date.fromisoformat, required=True, help="the last run")
    ask.add_argument("--cache", type=Path, required=True, help="where each run is kept as it arrives")
    ask.add_argument("--into", type=Path, required=True, help="a checkout of the archive's branch")
    asked = ask.parse_args()
    days = [asked.first + timedelta(days=n) for n in range((asked.to - asked.first).days + 1)]
    read_all(days, asked.cache)
    into = asked.into / "history"
    lacking = write_forecasts(days, asked.cache, into)
    last_day = write_airports(asked.to, into)
    about = {"first_run": str(asked.first), "last_run": str(asked.to), "last_day": str(last_day), "lacking": lacking}
    (into / "about.json").write_text(json.dumps(about, indent=1) + "\n")
    print(f"{len(days)} runs, and airports up to {last_day}. Lacking: {len(lacking)}")


if __name__ == "__main__":
    main()
