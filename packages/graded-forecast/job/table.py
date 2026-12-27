"""The whole archive as arrays, for the corrections: what was forecast, and what then happened.

Every array starts with the place, in the order of places.json, and then the run or the day, counted from the first run of
the history. A lead of one day is at index 0, and the morning comes before the evening. NaN is what is missing.
"""
from dataclasses import dataclass
from datetime import date, timedelta

import numpy as np
import pandas as pd

from .airports import HOURS_FOR_RAIN
from .archive import Archive
from .places import PLACES

LEADS, SLOTS = 5, ("am", "pm")
PLACE = {p.id: n for n, p in enumerate(PLACES)}
RAINY = np.array([p.rain for p in PLACES])
# How many days after a day its outcome is known when a run comes out: a morning's at once, an evening's and a day's rain
# the day after. A city whose readings come from the weather office is about four days behind.
KNOWN_AFTER = np.array([[0, 1] if p.live else [4, 4] for p in PLACES])


@dataclass
class Table:
    first: date              # the first run
    physics: np.ndarray      # °C [place, run, lead, slot]
    ai: np.ndarray
    ours: np.ndarray         # our correction as it was given, replayed or live
    half: np.ndarray         # and half the width of its band
    truth: np.ndarray        # °C [place, day, slot]
    physics_mm: np.ndarray   # mm in the day [place, run, lead]
    ai_mm: np.ndarray
    chance: np.ndarray       # the ensemble's, from 0 to 1
    wet: np.ndarray          # 1 or 0 [place, day], NaN where the day is not graded on rain

    @property
    def runs(self) -> int:
        return self.physics.shape[1]

    def index(self, day: date) -> int:
        return (day - self.first).days

    def day(self, index: int) -> date:
        return self.first + timedelta(days=index)


def empty(first: date, last: date) -> Table:
    """A table with nothing in it, for the runs from the first to the last."""
    runs, n = (last - first).days + 1, len(PLACES)
    hole = lambda *shape: np.full((n, *shape), np.nan)
    return Table(first, *(hole(runs, LEADS, 2) for _ in range(4)), hole(runs + LEADS, 2), *(hole(runs, LEADS) for _ in range(3)), hole(runs + LEADS))


def numbers(values: list) -> np.ndarray:
    return np.array(values, dtype=float)    # None becomes NaN


def add_run(t: Table, day: date, data: dict) -> None:
    """One run's file, saved or about to be."""
    r = t.index(day)
    for s, slot in enumerate(SLOTS):
        for name, into in (("physics", t.physics), ("ai", t.ai), ("ours", t.ours), ("half_band", t.half)):
            if name in data[slot]:
                into[:, r, :, s] = numbers(data[slot][name])
    for name, into in (("physics_mm", t.physics_mm), ("ai_mm", t.ai_mm), ("ensemble", t.chance)):
        into[:, r] = numbers(data["rain"][name])


def add_history(t: Table, folder) -> None:
    runs, days = t.runs, t.truth.shape[1]

    def spots(frame: pd.DataFrame, column: str, end: int):
        """Where each row belongs, for the rows that are inside the table."""
        at = (frame[column] - pd.Timestamp(t.first)).dt.days.to_numpy()
        inside = (at >= 0) & (at < end)
        return frame[inside], frame.id[inside].map(PLACE).to_numpy(), at[inside]

    f, n, r = spots(pd.read_parquet(folder / "forecasts.parquet"), "run", runs)
    step, model, value = f.step.to_numpy(), f.model.to_numpy(), f.v.to_numpy(dtype=float)
    for name, into, into_mm in (("ifs", t.physics, t.physics_mm), ("aifs", t.ai, t.ai_mm)):
        warm = (model == name) & (f.param == "2t").to_numpy() & (step >= 24)
        into[n[warm], r[warm], step[warm] // 24 - 1, step[warm] % 24 // 12] = value[warm]
        rain = (model == name) & (f.param == "tp").to_numpy()
        total = np.full((len(PLACES), runs, LEADS + 1), np.nan)
        total[n[rain], r[rain], step[rain] // 24 - 1] = value[rain]
        into_mm[:] = np.maximum(np.diff(total, axis=2), 0)
    c, n, r = spots(pd.read_parquet(folder / "rain-chance.parquet"), "run", runs)
    t.chance[n, r, c.lead.to_numpy() - 1] = c.chance_over_1mm.to_numpy(dtype=float) / 100
    o, n, d = spots(pd.read_parquet(folder / "airports.parquet"), "day", days)
    t.truth[n, d] = o[["am", "pm"]].to_numpy(dtype=float)
    t.wet[n, d] = np.where(RAINY[n] & (o.hours >= HOURS_FOR_RAIN), o.wet.fillna(0) > 0, np.nan)
    if (path := folder / "corrections.parquet").exists():
        g, n, r = spots(pd.read_parquet(path), "run", runs)
        lead, slot = g.lead.to_numpy() - 1, (g.slot == "pm").to_numpy().astype(int)
        t.ours[n, r, lead, slot], t.half[n, r, lead, slot] = g.ours.to_numpy(dtype=float), g.half_band.to_numpy(dtype=float)


def read(archive: Archive, last: date, first: date = date(2024, 3, 1)) -> Table:
    """The history, and over it every saved run and graded day, up to the runs of `last`."""
    t = empty(first, last)
    if (archive.root / "history" / "forecasts.parquet").exists():
        add_history(t, archive.root / "history")
    for day in archive.all("runs"):
        if first <= day <= last:
            add_run(t, day, archive.read("runs", day))
    for day in archive.all("days"):
        if 0 <= (d := t.index(day)) < t.truth.shape[1]:
            data = archive.read("days", day)
            t.truth[:, d] = numbers([data["am"], data["pm"]]).T
            t.wet[:, d] = numbers(data["rain"])
    return t
