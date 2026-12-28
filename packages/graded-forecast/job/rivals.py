"""The other weather models, for the same thirty cities and hours: America's physics model, and the AI models of Google,
Microsoft, Huawei and NVIDIA.

    python -m job.rivals --from 2024-03-01 --to 2026-12-27 --cache CACHE --into ARCHIVE     # the history, once

America's weather service runs those four AI models twice a day, and keeps every run where anyone can read it. It starts them
from ECMWF's own picture of the present, as ECMWF's two models are, so they differ only in what they make of it. A run is a
file of some three gigabytes. Its own table of contents says where each field starts, so only the fields that are wanted are
read, about half a megabyte each.
"""
import argparse
import io
import json
import zlib
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np

from . import grib, sources
from .places import PLACES
from .table import LEADS, SLOTS, WEATHER

AI = {"graphcast": "GRAP_v100_IFS", "aurora": "AURO_v100_IFS", "pangu": "PANG_v100_IFS", "fourcastnet": "FOUR_v200_IFS"}
RIVALS = WEATHER[2:]
STEPS = [24 * lead + hour for lead in range(1, LEADS + 1) for hour in (0, 12)]
EVERY = 6                                      # hours between two of an AI file's steps
ROWS, COLUMNS, APART = 721, 1440, 0.25         # its grid, from the north pole down and from Greenwich east
COLDEST, HOTTEST = -30, 55


def noaa_ai() -> sources.Host:
    return sources.Host("noaa-ai", "https://noaa-oar-mlwp-data.s3.amazonaws.com/", 8, tries=5, first_wait=1, longest_wait=15)


def noaa_gfs() -> sources.Host:
    return sources.Host("google-gfs", "https://storage.googleapis.com/global-forecast-system/", 8, tries=5, first_wait=1, longest_wait=15)


class Unlike(ValueError):
    """A file is not laid out as it always was, or says what cannot be. A guess would look like a forecast, so it is not read."""


class Broken(ValueError):
    """A file is cut short. About one in two hundred is, at the source, and stays so."""


# --- One field out of a large file --------------------------------------------------------------------------------------
class Far(io.RawIOBase):
    """A file on a host, read a piece at a time as something asks for it."""
    PIECE = 1 << 18

    def __init__(self, host: sources.Host, path: str, size: int):
        self.host, self.path, self.size, self.at, self.had = host, path, size, 0, {}

    def seekable(self) -> bool:
        return True

    def readable(self) -> bool:
        return True

    def tell(self) -> int:
        return self.at

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        self.at = offset + {io.SEEK_SET: 0, io.SEEK_CUR: self.at, io.SEEK_END: self.size}[whence]
        return self.at

    def readinto(self, into) -> int:
        done, wanted = 0, max(0, min(len(into), self.size - self.at))
        while done < wanted:
            piece, skip = divmod(self.at, self.PIECE)
            if piece not in self.had:
                start = piece * self.PIECE
                self.had[piece] = self.host.get(self.path, start, min(self.PIECE, self.size - start))
            some = self.had[piece][skip:skip + wanted - done]
            into[done:done + len(some)] = some
            done, self.at = done + len(some), self.at + len(some)
        return done


def _nearest() -> np.ndarray:
    """Where each place's nearest point is in the AI files' grid, along the earth's surface."""
    out = []
    for p in PLACES:
        rows, columns = (np.array([int(np.floor(x)), int(np.floor(x)) + 1]) for x in ((90 - p.lat) / APART, p.lon / APART))
        row, column = (a.ravel() for a in np.meshgrid(rows, columns, indexing="ij"))
        lat, lon = np.radians(90 - row * APART), np.radians(column * APART)
        here = np.radians([p.lat, p.lon])
        far = np.sin((lat - here[0]) / 2) ** 2 + np.cos(lat) * np.cos(here[0]) * np.sin((lon - here[1]) / 2) ** 2
        best = int(np.argmin(far))
        out.append(row[best] * COLUMNS + column[best] % COLUMNS)
    return np.array(out)


NEAREST = _nearest()


def contents(far: Far, day: date) -> list[tuple[int, int]]:
    """Where the file keeps the temperature two metres up at each wanted step: the first byte, and how many."""
    import h5py
    try:
        opened = h5py.File(far, "r")
    except OSError as error:
        raise Broken(f"{far.path} cannot be opened") from error
    with opened as file:
        try:
            field, grid = file["t2"], (file["latitude"][:], file["longitude"][:])
        except (OSError, KeyError) as error:
            raise Broken(f"{far.path} cannot be opened") from error
        began = int(datetime(day.year, day.month, day.day, tzinfo=timezone.utc).timestamp())
        hours = (file["time"][:].astype(np.int64) - began) / 3600
        as_ever = (field.attrs["units"] == b"K" and field.dtype == "<f4" and field.chunks == (1, ROWS, COLUMNS) and field.compression == "gzip" and field.shuffle
                   and np.array_equal(grid[0], 90 - APART * np.arange(ROWS)) and np.array_equal(grid[1], APART * np.arange(COLUMNS))
                   and file["time"].attrs["units"].startswith(b"seconds since 1970") and np.array_equal(hours, EVERY * np.arange(len(hours))))
        if not as_ever:
            raise Unlike(f"{far.path} is not laid out as it always was")
        spots = [field.id.get_chunk_info_by_coord((step // EVERY, 0, 0)) for step in STEPS]
        if any(s.filter_mask for s in spots):
            raise Unlike(f"{far.path} keeps a step in another way")
        if any(not s.size or s.byte_offset + s.size > far.size for s in spots):
            raise Broken(f"{far.path} lacks a step")
        return [(s.byte_offset, s.size) for s in spots]


def at_places(packed: bytes) -> list[float]:
    """°C at each place, from one packed step. Its four-byte numbers are kept with all the first bytes together, then all the second."""
    try:
        plain = np.frombuffer(zlib.decompress(packed), np.uint8).reshape(4, ROWS * COLUMNS)
    except zlib.error as error:
        raise Broken("A step cannot be unpacked") from error
    return (plain[:, NEAREST].T.copy().view("<f4").ravel().astype(float) - 273.15).tolist()


# --- One run -----------------------------------------------------------------------------------------------------------
def read_ai(host: sources.Host, model: str, day: date) -> list[list[float]] | None:
    """°C [step][place], or None when the run is not there."""
    name = AI[model]
    path = f"{name}/{day:%Y}/{day:%m%d}/{name}_{day:%Y%m%d}00_f000_f240_06.nc"
    size = host.size(path)
    return size and [at_places(host.get(path, *spot)) for spot in contents(Far(host, path, size), day)]


def read_gfs(host: sources.Host, day: date) -> list[list[float]] | None:
    out = []
    for step in STEPS:
        path = f"gfs.{day:%Y%m%d}/00/atmos/gfs.t00z.pgrb2.0p25.f{step:03d}"
        index = host.get(f"{path}.idx")
        if index is None:
            return None
        lines = [line.split(":") for line in index.decode().splitlines()]
        at = next((n for n, line in enumerate(lines) if line[3:5] == ["TMP", "2 m above ground"]), None)
        if at is None or at + 1 == len(lines):
            raise Broken(f"{path} has no temperature two metres up")
        start = int(lines[at][1])
        out.append(grib.decode(host.get(path, start, int(lines[at + 1][1]) - start), "2t", str(step), f"{day:%Y%m%d}").values)
    return out


def read(hosts: dict[str, sources.Host], model: str, day: date) -> list[list[float]] | None:
    """One model's temperatures for one run [step][place]. None when they are not out, or not all of them."""
    got = read_gfs(hosts["gfs"], day) if model == "gfs" else read_ai(hosts["ai"], model, day)
    if got and any(v is None or not COLDEST <= v <= HOTTEST for row in got for v in row):
        raise Unlike(f"{model} says something of {day} that no city here has had")
    return got


def hosts() -> dict[str, sources.Host]:
    return {"gfs": noaa_gfs(), "ai": noaa_ai()}


def by_slot(steps: list[list[float]]) -> dict[str, list[list[float]]]:
    """[slot][place][lead], as the archive has a run."""
    a = np.round(np.array(steps), 2).reshape(LEADS, 2, len(PLACES))
    return {slot: a[:, s].T.tolist() for s, slot in enumerate(SLOTS)}


# --- The history --------------------------------------------------------------------------------------------------------
_hosts: dict[str, sources.Host] = {}


def fill(job: tuple[date, str, str]) -> tuple[date, str, bool]:
    """Reads one model's run into the cache, unless it is there. A run that no host has is kept as null."""
    day, model, cache = job
    file = Path(cache) / model / f"{day}.json"
    if not file.exists():
        if not _hosts:
            _hosts.update(hosts())
        try:
            got = read(_hosts, model, day)
        except (sources.Refused, Unlike, Broken) as error:
            print(f"{day} {model}: {type(error).__name__}: {error}", flush=True)
            return day, model, False
        file.parent.mkdir(parents=True, exist_ok=True)
        part = file.with_suffix(".part")
        part.write_text(json.dumps(got and np.round(got, 3).tolist()))
        part.rename(file)
    return day, model, True


def write_history(cache: Path, days: list[date], into: Path) -> None:
    """One row a forecast, as the archive's history has the first two models."""
    import pandas as pd
    parts, ids = [], [p.id for p in PLACES]
    for model in RIVALS:
        for day in days:
            file = cache / model / f"{day}.json"
            got = json.loads(file.read_text()) if file.exists() else None
            if got:
                a = np.array(got)
                parts.append(pd.DataFrame({"run": pd.Timestamp(day), "id": np.tile(ids, len(STEPS)), "model": model, "step": np.repeat(STEPS, len(ids)), "v": a.ravel()}))
    pd.concat(parts, ignore_index=True).astype({"step": "int16", "v": "float32"}).round({"v": 2}).to_parquet(into / "history" / "rivals.parquet", index=False, compression="zstd")


def main() -> None:
    ask = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ask.add_argument("--from", dest="first", type=date.fromisoformat, default=date(2024, 3, 1))
    ask.add_argument("--to", type=date.fromisoformat, required=True, help="the last run")
    ask.add_argument("--cache", type=Path, required=True, help="where each run is kept as it arrives")
    ask.add_argument("--into", type=Path, help="a checkout of the archive's branch")
    ask.add_argument("--models", nargs="+", choices=RIVALS, default=RIVALS)
    asked = ask.parse_args()
    days = [asked.first + timedelta(days=n) for n in range((asked.to - asked.first).days + 1)]
    # The newest first, so that a history that is cut short still holds the days that are graded.
    jobs, failed = [(day, model, str(asked.cache)) for day in reversed(days) for model in asked.models], 0
    with ProcessPoolExecutor(8) as pool:
        for n, (_, _, good) in enumerate(pool.map(fill, jobs), 1):
            failed += not good
            if n % 200 == 0:
                print(f"{n} of {len(jobs)} runs read, {failed} not", flush=True)
    if asked.into:
        write_history(asked.cache, days, asked.into)


if __name__ == "__main__":
    main()
