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
# The seven weather models: ECMWF's two, and those that `rivals.py` reads.
WEATHER = ("physics", "ai", "gfs", "graphcast", "aurora", "pangu", "fourcastnet")
# Our larger models, from `larger.py`.
LARGER = ("blend", "grove", "net", "team")
RAINY = np.array([p.rain for p in PLACES])
# How many days after a day its outcome is known when a run comes out: a morning's at once, an evening's and a day's rain
# the day after. A city whose readings come from the weather office is about four days behind.
KNOWN_AFTER = np.array([[0, 1] if p.live else [4, 4] for p in PLACES])


@dataclass
class Table:
    first: date              # the first run
    # °C [place, run, lead, slot]
    physics: np.ndarray
    ai: np.ndarray
    rivals: np.ndarray       # the other five weather models, in one more dimension at the end
    ours: np.ndarray         # our corrections as they were given, replayed or live
    half: np.ndarray         # half the width of the band around `ours`
    larger: np.ndarray       # our four larger models, in one more dimension at the end
    team_half: np.ndarray    # half the width of the band around the last of them
    line: np.ndarray
    running: np.ndarray
    same: np.ndarray         # as a run's file has it. The history keeps none
    # °C [place, day, slot]
    truth: np.ndarray        # the airport's thermometer
    analysis: np.ndarray     # ECMWF's own analysis
    # [place, run, lead]
    physics_mm: np.ndarray   # mm in the day
    ai_mm: np.ndarray
    chance: np.ndarray       # the ensemble's, from 0 to 1, like all that follow
    usual: np.ndarray
    rain_ours: np.ndarray
    rain_trees: np.ndarray
    rain_same: np.ndarray    # as a run's file has it
    wet: np.ndarray          # 1 or 0 [place, day], NaN where the day is not graded on rain
    bets: np.ndarray         # the visitors' [place, day, 3]: how many, the middle one in °C, and the middle chance of rain
    live: np.ndarray         # whether a run was saved in time, with our corrections in it [run]

    @property
    def weather(self) -> np.ndarray:
        """What all seven weather models said [place, run, lead, slot, model]."""
        return np.concatenate([self.physics[..., None], self.ai[..., None], self.rivals], axis=4)

    @property
    def best(self) -> tuple[np.ndarray, np.ndarray]:
        """The one of ours that the page shows, with half its band. That is `team`, or `ours` until the other weather models are in."""
        lacks = np.isnan(self.larger[..., -1])
        return np.where(lacks, self.ours, self.larger[..., -1]), np.where(lacks, self.half, self.team_half)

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
    return Table(first, *(hole(runs, LEADS, 2) for _ in range(2)), hole(runs, LEADS, 2, len(WEATHER) - 2), hole(runs, LEADS, 2), hole(runs, LEADS, 2), hole(runs, LEADS, 2, len(LARGER)), *(hole(runs, LEADS, 2) for _ in range(4)), *(hole(runs + LEADS, 2) for _ in range(2)),
                 *(hole(runs, LEADS) for _ in range(7)), hole(runs + LEADS), hole(runs + LEADS, 3), np.zeros(runs, dtype=bool))


def numbers(values: list) -> np.ndarray:
    return np.array(values, dtype=float)    # None becomes NaN


def add_run(t: Table, day: date, data: dict) -> None:
    """One run's file, saved or about to be."""
    r = t.index(day)
    for s, slot in enumerate(SLOTS):
        for name, into in (("same", t.same), ("physics", t.physics), ("ai", t.ai), ("line", t.line), ("running", t.running), ("ours", t.ours), ("half_band", t.half)):
            if name in data[slot]:
                into[:, r, :, s] = numbers(data[slot][name])
    for name, into in (("same", t.rain_same), ("physics_mm", t.physics_mm), ("ai_mm", t.ai_mm), ("ensemble", t.chance), ("usual", t.usual), ("ours", t.rain_ours), ("trees", t.rain_trees)):
        if name in data["rain"]:
            into[:, r] = numbers(data["rain"][name])
    t.live[r] = data["late"] is False and data["models"] is not None


def add_rivals(t: Table, day: date, data: dict) -> None:
    """The file with one run's other weather models and our larger ones. A run is live only when both of its files were saved in
    time."""
    r = t.index(day)
    for s, slot in enumerate(SLOTS):
        for names, into in ((WEATHER[2:], t.rivals), (LARGER, t.larger)):
            for i, name in enumerate(names):
                if name in data[slot]:
                    into[:, r, :, s, i] = numbers(data[slot][name])
        if "half_band" in data[slot]:
            t.team_half[:, r, :, s] = numbers(data[slot]["half_band"])
    t.live[r] = t.live[r] and data["late"] is False


def add_history(t: Table, folder) -> None:
    runs, days = t.runs, t.truth.shape[1]

    def spots(frame: pd.DataFrame, column: str, end: int):
        """Where each row belongs, for the rows that are inside the table."""
        at = (frame[column] - pd.Timestamp(t.first)).dt.days.to_numpy()
        inside = (at >= 0) & (at < end)
        return frame[inside], frame.id[inside].map(PLACE).to_numpy(dtype=int), at[inside]

    f, n, r = spots(pd.read_parquet(folder / "forecasts.parquet"), "run", runs)
    step, model, value = f.step.to_numpy(), f.model.to_numpy(), f.v.to_numpy(dtype=float)
    for name, into, into_mm in (("ifs", t.physics, t.physics_mm), ("aifs", t.ai, t.ai_mm)):
        warm = (model == name) & (f.param == "2t").to_numpy() & (step >= 24)
        into[n[warm], r[warm], step[warm] // 24 - 1, step[warm] % 24 // 12] = value[warm]
        rain = (model == name) & (f.param == "tp").to_numpy()
        total = np.full((len(PLACES), runs, LEADS + 1), np.nan)
        total[n[rain], r[rain], step[rain] // 24 - 1] = value[rain]
        into_mm[:] = np.maximum(np.diff(total, axis=2), 0)
    for s, (name, at) in enumerate((("ifs", 0), ("an12", None))):
        a, n, d = spots(pd.read_parquet(folder / "forecasts.parquet", filters=[("model", "==", name), ("param", "==", "2t")] + ([("step", "==", at)] if at is not None else [])), "run", days)
        t.analysis[n, d, s] = a.v.to_numpy(dtype=float)
    c, n, r = spots(pd.read_parquet(folder / "rain-chance.parquet"), "run", runs)
    t.chance[n, r, c.lead.to_numpy() - 1] = c.chance_over_1mm.to_numpy(dtype=float) / 100
    o, n, d = spots(pd.read_parquet(folder / "airports.parquet"), "day", days)
    t.truth[n, d] = o[["am", "pm"]].to_numpy(dtype=float)
    t.wet[n, d] = np.where(RAINY[n] & (o.hours >= HOURS_FOR_RAIN), o.wet.fillna(0) > 0, np.nan)
    if (path := folder / "rivals.parquet").exists():
        v, n, r = spots(pd.read_parquet(path), "run", runs)
        step = v.step.to_numpy()
        t.rivals[n, r, step // 24 - 1, step % 24 // 12, v.model.map({name: i for i, name in enumerate(WEATHER[2:])}).to_numpy()] = v.v.to_numpy(dtype=float)
    if (path := folder / "corrections.parquet").exists():
        g, n, r = spots(pd.read_parquet(path), "run", runs)
        lead, slot = g.lead.to_numpy() - 1, (g.slot == "pm").to_numpy().astype(int)
        for name, into in (("line", t.line), ("running", t.running), ("ours", t.ours), ("half_band", t.half), ("team_half", t.team_half), *((name, t.larger[..., i]) for i, name in enumerate(LARGER))):
            if name in g:
                into[n, r, lead, slot] = g[name].to_numpy(dtype=float)
    if (path := folder / "rain-corrections.parquet").exists():
        g, n, r = spots(pd.read_parquet(path), "run", runs)
        for name, into in (("usual", t.usual), ("ours", t.rain_ours), ("trees", t.rain_trees)):
            into[n, r, g.lead.to_numpy() - 1] = g[name].to_numpy(dtype=float)


def read(archive: Archive, last: date, first: date = date(2024, 3, 1)) -> Table:
    """The history, and over it every saved run and graded day, up to the runs of `last`."""
    t = empty(first, last)
    if (archive.root / "history" / "forecasts.parquet").exists():
        add_history(t, archive.root / "history")
    for day in archive.all("runs"):
        if first <= day <= last:
            add_run(t, day, archive.read("runs", day))
    for day in archive.all("rivals"):
        if first <= day <= last:
            add_rivals(t, day, archive.read("rivals", day))
    for day in archive.all("days"):
        if 0 <= (d := t.index(day)) < t.truth.shape[1]:
            data = archive.read("days", day)
            t.truth[:, d] = numbers([data["am"], data["pm"]]).T
            t.analysis[:, d] = numbers([data["analysis_am"], data["analysis_pm"]]).T
            t.wet[:, d] = numbers(data["rain"])
            if crowd := data.get("crowd"):
                t.bets[:, d] = numbers([crowd["n"], crowd["temp"], crowd["rain"]]).T
    return t
