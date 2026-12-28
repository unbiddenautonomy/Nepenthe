"""The whole forecast, to be looked at: every field that both models give, for the thirty cities and for a map, fifteen days ahead.

    python -m job.wide --day 2026-12-27 --site SITE

Only temperature and rain, up to five days ahead, are graded. The rest is neither graded nor kept in the archive, because Google
holds the files for years and any day can be read again. `forecast.json` holds the cities, and `map/ai-temperature.bin` one
layer of the map.
"""
import argparse
import gzip
import json
import sys
import time
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import numpy as np

from . import grib, sources
from .pack import write
from .places import PLACES

STEPS = {"physics": [*range(0, 145, 3), *range(150, 361, 6)], "ai": [*range(0, 361, 6)]}
FROM_THE_START = {"tp", "10fg", "10fg3"}      # these say what has happened since, so step 0 has nothing to say
FIELDS = {"physics": ["2t", "2d", "10u", "10v", "tcc", "msl", "tp", "10fg", "10fg3"], "ai": ["2t", "2d", "10u", "10v", "tcc", "msl", "tp"]}
ON_MAP = ["2t", "10u", "10v", "tp"]
CHANCES = ["tpg1", "tpg10", "10fgg15"]       # of 1 mm and of 10 mm in a day, and of a gust over 15 metres a second
DAYS = 15
MEMBERS = 50
BOX = (38.0, 66.0, 0.5, 67, 67)              # the map's north and west edge, its step, its rows and its columns
LAYERS = {"temperature": (2.5, 45), "east": (4, 32), "north": (4, 32), "rain": (18, 0)}   # a byte is by * (value + plus)
AT_ONCE = 8                                  # reads in all, which is what the job promises Google
WORKERS = 4                                  # each opens its messages on a processor of its own


class NotYet(Exception):
    """A part of the run is not there. The files come over three hours, and the last of them eight and a half after the run."""


@dataclass(frozen=True)
class Part:
    """One of ECMWF's files, and what is wanted of it: (field, step, member) for the cities, and for the map if `mapped`."""
    model: str
    file: str
    wanted: tuple[tuple[str, str, int | None], ...]
    mapped: bool = False


def parts(day: date) -> list[Part]:
    run = f"{day:%Y%m%d}/00z/"
    name = lambda folder, step, kind: f"{run}{folder}/{day:%Y%m%d}000000-{step}h-{kind}"
    out = [Part(model, name(sources.folder(model, day), step, "oper-fc"), tuple((f, str(step), None) for f in FIELDS[model] if step or f not in FROM_THE_START), step % 6 == 0)
           for model in STEPS for step in STEPS[model]]
    out += [Part("members", name("ifs/0p25/enfo", 24 * d + 12, "enfo-ef"), tuple(("2t", str(24 * d + 12), m) for m in range(1, MEMBERS + 1))) for d in range(DAYS)]
    spans = {240: range(10), 360: range(10, DAYS)}
    return out + [Part("chances", name("ifs/0p25/enfo", step, "enfo-ep"), tuple((f, f"{24 * d}-{24 * d + 24}", None) for f in CHANCES for d in spans[step])) for step in spans]


def read_part(host: sources.Host, day: date, part: Part) -> dict[tuple[str, str, int | None], tuple[np.ndarray, np.ndarray | None]]:
    """What a file says for each city and, where asked, at each point of the map. A field that the file lacks is left out."""
    index = host.get(part.file + ".index")
    if index is None:
        raise NotYet(part.file)
    rows = {(r["param"], r["step"], int(r["number"]) if "number" in r else None): r for r in map(json.loads, index.decode().splitlines()) if r["levtype"] == "sfc"}
    there = [w for w in part.wanted if w in rows]
    with ThreadPoolExecutor(max(1, host.at_once)) as pool:
        messages = pool.map(lambda w: host.get(part.file + ".grib2", rows[w]["_offset"], rows[w]["_length"]), there)
        out = {}
        for (field, step, member), message in zip(there, messages):
            if message is None:
                raise NotYet(part.file)
            with grib.opened(message, field, step, f"{day:%Y%m%d}") as handle:
                values = grib.everywhere(handle)
                drawn = values[grib.points(handle, *BOX)] if part.mapped and field in ON_MAP else None
                out[field, step, member] = values[grib.nearest(handle)], drawn
    return out


_host: sources.Host | None = None
bytes_read = 0           # by all the workers, for the Ledger


def _start() -> None:
    global _host
    _host = sources.google(at_once=AT_ONCE // WORKERS, patience=120)


def _work(task: tuple[date, Part]) -> tuple[dict, int]:
    before = _host.bytes
    return read_part(_host, *task), _host.bytes - before


def with_workers(day: date, wanted: list[Part]) -> list[dict]:
    """Every part, read side by side and opened on several processors, which is most of the work."""
    global bytes_read
    with ProcessPoolExecutor(WORKERS, initializer=_start) as pool:
        done = list(pool.map(_work, [(day, p) for p in wanted]))
    bytes_read += sum(n for _, n in done)
    return [got for got, _ in done]


# --- From fields to what the page shows -----------------------------------------------------------------------------------
def humidity(t: np.ndarray, dew: np.ndarray) -> np.ndarray:
    """How full of water the air is, in percent, by Magnus's formula with the constants of Alduchov and Eskridge, 1996."""
    return np.clip(100 * np.exp(17.625 * dew / (243.04 + dew) - 17.625 * t / (243.04 + t)), 0, 100)


def fallen(total: np.ndarray) -> np.ndarray:
    """Millimetres in each six hours, from a sum that starts at the run. The sum may sink by a hair where the file was rounded."""
    return np.maximum(np.diff(total, axis=0), 0)


def plain(a: np.ndarray, places: int = 0) -> list:
    """Lists with None for what is missing, and whole numbers where no places are asked for."""
    if a.ndim > 1:
        return [plain(x, places) for x in a]
    return [None if np.isnan(v) else round(float(v), places) + 0.0 if places else int(round(float(v))) for v in a]


def frames(values: np.ndarray, by: float, plus: float) -> bytes:
    """A layer of the map: one byte for each point, frame after frame, each written as its change from the one before."""
    whole = np.clip(np.round(by * (values + plus)), 0, 255)
    if np.isnan(whole).any():
        raise ValueError("The map has a hole in it")
    whole = whole.astype(np.uint8)
    return gzip.compress(np.concatenate([whole[:1], np.diff(whole, axis=0)]).tobytes(), 9, mtime=0)


def files(day: date, wanted: list[Part], got: list[dict]) -> dict[str, dict | bytes]:
    of = lambda model: [(p, g) for p, g in zip(wanted, got) if p.model == model]
    nothing, blank = np.full(len(PLACES), np.nan), np.full(BOX[3:], np.nan)
    models, maps = {}, {}
    for model, steps in STEPS.items():
        read = [g for _, g in of(model)]
        # A field that is not in the file is nan everywhere. [step, place] for the cities, [step, row, column] for the map
        at = lambda field: np.array([g.get((field, str(s), None), (nothing,))[0] for s, g in zip(steps, read)])
        drawn = lambda field: np.array([g.get((field, str(s), None), (nothing, blank))[1] for s, g in zip(steps, read) if s % 6 == 0])
        t, east, north, total = at("2t"), at("10u"), at("10v"), at("tp")
        total[0] = 0                                       # nothing has fallen when the run starts
        models[model] = {"temperature": (t, 1), "humidity": (humidity(t, at("2d")), 0), "wind": (np.hypot(east, north) * 3.6, 0),
                         "from": (np.degrees(np.arctan2(-east, -north)) % 360, 0), "cloud": (at("tcc") * 100, 0),
                         "pressure": (at("msl"), 0), "rain": (fallen(total[[i for i, s in enumerate(steps) if s % 6 == 0]]), 1)}
        if model == "physics":
            gust = at("10fg")
            models[model]["gust"] = (np.where(np.isnan(gust), at("10fg3"), gust) * 3.6, 0)
        amount = drawn("tp")
        amount[0] = 0
        # Rain is drawn by its root, so that a drizzle shows and a cloudburst still fits.
        layers = {"temperature": drawn("2t"), "east": drawn("10u"), "north": drawn("10v"), "rain": np.sqrt(np.concatenate([amount[:1], fallen(amount)]))}
        maps |= {f"map/{model}-{name}.bin": frames(values, *LAYERS[name]) for name, values in layers.items()}
    members = np.array([[values for values, _ in g.values()] for _, g in of("members")])                            # [day, member, place]
    chances = {k: values for _, g in of("chances") for k, (values, _) in g.items()}
    chance = lambda field: np.array([chances.get((field, f"{24 * d}-{24 * d + 24}", None), nothing) for d in range(DAYS)]) * 100
    out = {"v": 1, "run": str(day), "steps": STEPS, "map": {**dict(zip(("north", "west", "step", "rows", "columns"), BOX)), "layers": LAYERS}}
    # Every table is [place, step] or [place, day], so that a city is one row of each.
    for model, fields in models.items():
        out[model] = {name: plain(a.T, places) for name, (a, places) in fields.items()}
    out["ensemble"] = {"low_middle_high": [plain(q.T, 1) for q in np.percentile(members, [10, 50, 90], axis=1)],
                       "wet": plain(chance("tpg1").T), "soaked": plain(chance("tpg10").T), "blown": plain(chance("10fgg15").T)}
    return {"forecast.json": out} | maps


def make(day: date, site: Path, read: Callable[[date, list[Part]], list[dict]] = with_workers) -> bool:
    """Writes the files for a run. False when ECMWF has not put all of it out yet."""
    wanted = parts(day)
    try:
        got = read(day, wanted)
    except NotYet as error:
        print(f"The whole run of {day} is not out yet: {error}")
        return False
    for name, data in files(day, wanted, got).items():
        write(site / name, data)
    return True


def main() -> int:
    ask = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ask.add_argument("--day", type=date.fromisoformat, required=True, help="the day whose midnight-UTC run to read")
    ask.add_argument("--site", type=Path, required=True, help="where the files that the page reads go")
    asked = ask.parse_args()
    began = time.monotonic()
    done = make(asked.day, asked.site)
    print(f"{time.monotonic() - began:.0f} seconds")
    return 0 if done else 1


if __name__ == "__main__":
    sys.exit(main())
