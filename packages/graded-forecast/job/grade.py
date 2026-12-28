"""Scores the forecasters, and says which gaps between them are real.

Every forecaster is scored on the same city-days: one that is missing for a day drops that day for all. Live and replayed
runs are two periods, never added together. A run is live when it was saved in time with our corrections in it.

    league(table) gives everything the Board shows. The page can work each row out again from the raw numbers, so the one
    thing here that is random, the resampling, uses a generator of ten lines that both have.
"""
from collections.abc import Callable
from datetime import date

import numpy as np
from scipy.optimize import isotonic_regression
from scipy.stats import t as student

from . import correct
from .places import PLACES
from .table import LARGER, LEADS, RAINY, WEATHER, Table

OURS = ("line", "running", "ours", *LARGER)
TEMPERATURE = ("same", *WEATHER, *OURS)
RAIN = ("same", "usual", "physics", "ai", "ensemble", "ours", "trees")
REPLAYED_FROM = date(2025, 6, 1)
# Which forecaster does better drifts slowly, so days that are near each other are no separate proof. Days are drawn in
# blocks of twenty, and a city's test counts twenty days of likeness. With ten, the intervals come out a tenth narrower.
BLOCK, RESAMPLES = 20, 2000
FEWEST_DAYS = 60                        # below this no interval is given, and no test is made
FALSE_FINDS = 0.10                      # of the cities called different, the share that may be so by chance
WORST = 10                              # misses of each forecaster, in the gallery of failures
WET_MM = 1                              # a model says rain when it has this much
CITY_PAIRS = (("physics", "ai"), ("ai", "team"), ("running", "team"), ("ours", "team"))
GROUPS = {"weather": WEATHER, "all": TEMPERATURE}    # in each of them the map shows which one is closest in a city
ALIKE = (*WEATHER, "team")
CURVES = ("usual", "ensemble", "ours", "trees")
SEASONS = {"winter": (12, 1, 2), "summer": (3, 4, 5), "monsoon": (6, 7, 8, 9), "autumn": (10, 11)}


# --- What was said, and what happened -----------------------------------------------------------------------------------
def said(t: Table) -> tuple[np.ndarray, np.ndarray]:
    """Every temperature [forecaster, place, run, lead, slot], and every chance of rain [forecaster, place, run, lead]. The
    history has no `same`, so there it is worked out from what was known."""
    old = np.isnan(t.same).all(axis=(0, 2, 3))
    same = np.where(old[:, None, None], correct.last_known(t, t.truth, correct.KNOWN_AFTER)[:, :, None], t.same)
    rain_same = np.where(old[:, None], correct.last_known(t, t.wet[..., None], correct.RAIN_AFTER), t.rain_same)
    yes = lambda mm: np.where(np.isnan(mm), np.nan, mm >= WET_MM)
    rain = np.stack([rain_same, t.usual, yes(t.physics_mm), yes(t.ai_mm), t.chance, t.rain_ours, t.rain_trees])
    rain[:, ~RAINY] = np.nan
    return np.stack([same, *np.moveaxis(t.weather, -1, 0), t.line, t.running, t.ours, *np.moveaxis(t.larger, -1, 0)]), rain


def fair(loss: np.ndarray) -> np.ndarray:
    """The losses, without any that not every forecaster has."""
    return np.where(np.isnan(loss).any(axis=0), np.nan, loss)


# --- Is a gap real ------------------------------------------------------------------------------------------------------
def draws(seed: int, many: int, below: int) -> np.ndarray:
    """Whole numbers from 0 up to `below`, from the generator mulberry32, which the page has too."""
    out, a = np.empty(many, dtype=np.int64), seed
    for i in range(many):
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        x = ((a ^ a >> 15) * (a | 1)) & 0xFFFFFFFF
        x ^= (x + ((x ^ x >> 7) * (x | 61) & 0xFFFFFFFF)) & 0xFFFFFFFF
        out[i] = (x ^ x >> 14) * below >> 32
    return out


def intervals(total: np.ndarray, count: np.ndarray) -> tuple[np.ndarray, np.ndarray] | None:
    """The 95% intervals of some averages over city-days, from the sum and the number of city-days on each day [day, ...]
    and [day]. Days are drawn in blocks, because the misses of neighbouring days are alike."""
    there = count > 0
    total, count = total[there], count[there]
    days = len(count)
    if days < FEWEST_DAYS:
        return None
    blocks = -(-days // BLOCK)
    add = lambda a: np.concatenate([np.zeros((1, *a.shape[1:])), np.cumsum(a, axis=0)])
    in_block = lambda a: add(a)[BLOCK:] - add(a)[:-BLOCK]
    start = draws(1, RESAMPLES * blocks, days - BLOCK + 1).reshape(RESAMPLES, blocks)
    sums, counts = in_block(total)[start].sum(axis=1), in_block(count)[start].sum(axis=1)
    low, high = np.percentile(sums / counts.reshape(-1, *[1] * (total.ndim - 1)), [2.5, 97.5], axis=0)
    return low, high


def ranks(averages: np.ndarray, low: np.ndarray, high: np.ndarray) -> list[int]:
    """Places in the league. A forecaster shares the place of the best one above it that it cannot be told from: the
    interval of the gap between them holds zero. `low` and `high` are those of row less column."""
    order, out, leader = np.argsort(averages, kind="stable"), [0] * len(averages), None
    for position, i in enumerate(order, 1):
        if leader is None or low[i, leader] > 0 or high[i, leader] < 0:
            leader, place = i, position
        out[i] = place
    return out


def diebold_mariano(gap: np.ndarray, alike: int = BLOCK, fade: bool = True) -> float:
    """The chance of an average gap this far from zero if there were none (Diebold and Mariano 1995, with the correction for
    small samples of Harvey, Leybourne and Newbold 1997). `gap` is one loss less another, day by day.

    The papers count the likeness of days up to the number of days ahead, less one. That is right for a forecast that has
    learnt all it can. These models lean one way for weeks, and their gaps are alike for much longer: counted the papers'
    way, chance alone would be half as wide as it is. So `alike` days count, with weights that fade to nothing (Newey and
    West 1987). Without `fade` it is the papers' own test."""
    n, off = len(gap), gap - gap.mean()
    weight = lambda k: 1 - k / (alike + 1) if fade else 1
    spread = sum((1 if k == 0 else 2 * weight(k)) * (off[k:] @ off[:n - k]) for k in range(alike + 1)) / n
    if spread <= 0:
        return 1.0
    ahead = alike + 1
    harvey = (n + 1 - 2 * ahead + ahead * (ahead - 1) / n) / n
    return float(2 * student.sf(abs(gap.mean()) / np.sqrt(spread / n) * np.sqrt(harvey), n - 1))


def found(chances: np.ndarray, limit: float = FALSE_FINDS) -> np.ndarray:
    """Which of many tests to believe, so that at most this share of them is expected to be false (Benjamini and Hochberg
    1995)."""
    order = np.argsort(chances)
    passes = np.flatnonzero(chances[order] <= limit * np.arange(1, len(chances) + 1) / len(chances))
    out = np.zeros(len(chances), dtype=bool)
    out[order[:passes[-1] + 1 if len(passes) else 0]] = True
    return out


# --- Is a chance honest -------------------------------------------------------------------------------------------------
def reliability(chance: np.ndarray, wet: np.ndarray) -> dict:
    """How often it rained when a forecaster said so, as a curve that can only rise (CORP: Dimitriadis, Gneiting and Jordan
    2021), and the Brier score in its three parts: score = off + unknown - told."""
    levels, where, many = np.unique(chance, return_inverse=True, return_counts=True)
    fit = isotonic_regression(np.bincount(where, wet) / many, weights=many)
    brier = lambda p: float(np.mean((p - wet) ** 2))
    score, mended, blind = brier(chance), brier(fit.x[where]), brier(np.full(len(wet), wet.mean()))
    edges = fit.blocks
    curve = [[float(levels[a]), float(levels[b - 1]), float(fit.x[a]), int(many[a:b].sum())] for a, b in zip(edges, edges[1:])]
    return {"off": score - mended, "told": blind - mended, "unknown": blind, "curve": curve}


# --- The league ---------------------------------------------------------------------------------------------------------
def tidy(a, places: int):
    """Rounded, as plain lists, with None for NaN."""
    if isinstance(a, (list, tuple, np.ndarray)):
        return [tidy(x, places) for x in a]
    return None if a is None or np.isnan(a) else round(float(a), places) + 0.0


def table_of(loss: np.ndarray, names: tuple, places: int) -> dict:
    """One table of the league. `loss` is fair, and is [forecaster, place, run, lead, slot]."""
    there = ~np.isnan(loss[0])
    n = there.sum(axis=(0, 1, 3))
    out = {"n": n.tolist(), "days": there.any(axis=(0, 3)).sum(axis=0).tolist(), "average": [], "rank": [], "gaps": []}
    zeroed = np.where(there, loss, 0)
    for lead in range(LEADS):
        if not n[lead]:
            for key in ("average", "rank", "gaps"):
                out[key].append(None)
            continue
        by_day, count = zeroed[:, :, :, lead].sum(axis=(1, 3)).T, there[:, :, lead].sum(axis=(0, 2))
        average = by_day.sum(axis=0) / n[lead]
        out["average"].append(tidy(average, places))
        one, two = np.triu_indices(len(names), 1)
        between = intervals(by_day[:, one] - by_day[:, two], count)
        if between is None:
            out["rank"].append(None)
            out["gaps"].append(None)
            continue
        low, high = (np.zeros((len(names), len(names))) for _ in range(2))
        low[one, two], high[one, two], low[two, one], high[two, one] = *between, -between[1], -between[0]
        out["rank"].append(ranks(average, low, high))
        # Each gap is the first forecaster's average less the second's, with its interval. With fifteen of them only some are
        # kept: those to the best one, those between neighbours in the league, and those that every city is asked about.
        order = np.argsort(average, kind="stable")
        pairs = [*((order[0], other) for other in order[1:]), *zip(order, order[1:]), *(map(names.index, p) for p in CITY_PAIRS if set(p) <= set(names))]
        near = {frozenset(map(int, pair)) for pair in pairs}
        out["gaps"].append([[names[i], names[j], *tidy([average[i] - average[j], low[i, j], high[i, j]], places)] for i, j in zip(one, two) if {i, j} in near])
    return out


def cities_of(loss: np.ndarray, names: tuple, places: int) -> dict:
    """How many forecasts were graded in each city [lead][city], its own averages [forecaster][lead][city], and for some pairs
    whether the gap can be believed there: 1 when the first forecaster misses by less, 2 when the second does, 0 when it cannot
    be told, None with too few days. For a group it is 1 when its best can be told from its second."""
    there = ~np.isnan(loss)
    with np.errstate(invalid="ignore"):
        average = np.where(there, loss, 0).sum(axis=(2, 4)) / there.sum(axis=(2, 4))

    def tests(first: Callable[[int, int], int], second: Callable[[int, int], int]) -> list:
        """Whether one forecaster can be told from another, in each city and for each lead."""
        rows = []
        for lead in range(LEADS):
            many, row, series = there[0, :, :, lead].sum(axis=2), [None] * len(PLACES), {}
            for n in np.flatnonzero((many > 0).sum(axis=1) >= FEWEST_DAYS):
                gap = loss[first(n, lead), n, :, lead] - loss[second(n, lead), n, :, lead]
                series[n] = (np.where(there[0, n, :, lead], gap, 0).sum(axis=1)[many[n] > 0] / many[n][many[n] > 0])
            if series:
                sure = found(np.array([diebold_mariano(s) for s in series.values()]))
                for (n, s), believed in zip(series.items(), sure):
                    row[n] = 0 if not believed else 1 if s.mean() < 0 else 2
            rows.append(row)
        return rows

    better = {f"{a}-{b}": tests(lambda n, lead, i=names.index(a): i, lambda n, lead, i=names.index(b): i) for a, b in CITY_PAIRS if a in names and b in names}
    for group, of in GROUPS.items():
        if set(of) <= set(names):
            among = np.array([names.index(name) for name in of])
            place = lambda k: lambda n, lead: among[np.argsort(average[among, n, lead], kind="stable")[k]]
            better[group] = tests(place(0), place(1))
    return {"n": there[0].sum(axis=(1, 3)).T.tolist(), "average": tidy(average.transpose(0, 2, 1), places), "better": better}


def band_of(t: Table, truth: np.ndarray, runs: np.ndarray) -> dict:
    """The share of outcomes that fell inside the 80% band that the page draws, and how many there were, for each lead: in all, and by season."""
    given, half = t.best
    inside = np.where(np.isnan(half) | np.isnan(truth) | np.isnan(given), np.nan, np.abs(truth - given) <= half + 1e-9)[:, runs]
    month = np.array([t.day(d).month for d in range(t.runs + LEADS)])[(np.arange(t.runs)[:, None] + np.arange(1, LEADS + 1))[runs]]
    out = {}
    for name, months in ({"all": tuple(range(1, 13))} | SEASONS).items():
        x = np.where(np.isin(month, months)[None, :, :, None], inside, np.nan)
        n = (~np.isnan(x)).sum(axis=(0, 1, 3))
        with np.errstate(invalid="ignore"):
            out[name] = [[tidy(share, 4), int(k)] for share, k in zip(np.nansum(x, axis=(0, 1, 3)) / n, n)]
    return out


def failures(t: Table) -> dict:
    """The ten evenings and mornings on which each forecaster missed by most, a day ahead by airport thermometers. Nobody picks
    them. A row is the city, day and hour (1 for the evening), what was said, what the airport read, what ECMWF's own analysis
    had, what the airport read at that hour a day before and a day after, and whether it reported rain. The last four are there
    because the worst misses of all are now and then the thermometer's."""
    temperature, _ = said(t)
    miss, out = fair(np.abs(temperature - correct.at_target(t, t.truth)))[:, :, :, 0], {}
    for period, runs in periods(t):
        out[period] = {}
        for name, a, says in zip(TEMPERATURE, miss, temperature[:, :, :, 0]):
            a = np.where(runs[None, :, None] & ~np.isnan(a), a, -1)
            rows = [tuple(map(int, np.unravel_index(i, a.shape))) for i in np.argsort(-a, axis=None, kind="stable")[:WORST]]
            near = lambda n, d, s: None if d >= t.truth.shape[1] else t.truth[n, d, s]
            out[period][name] = [[PLACES[n].id, str(t.day(r + 1)), s, *tidy([says[n, r, s], t.truth[n, r + 1, s], t.analysis[n, r + 1, s], near(n, r, s), near(n, r + 2, s), t.wet[n, r + 1]], 1)]
                                 for n, r, s in rows if a[n, r, s] >= 0]
    return out


def crowd_of(loss: np.ndarray, names: tuple, places: int) -> dict:
    """The visitors' middle bet against every forecaster, on the city-days that all of them have. `loss` is [forecaster,
    place, run], and the crowd is the last. Each gap is the crowd's average less the other's, with its interval."""
    loss = fair(loss)
    there = ~np.isnan(loss[0])
    by_day, count = np.where(there, loss, 0).sum(axis=1).T, there.sum(axis=0)
    n = int(count.sum())
    average, between = by_day.sum(axis=0) / n if n else None, intervals(by_day[:, -1:] - by_day[:, :-1], count)
    return {"n": n, "days": int((count > 0).sum()), "average": n and tidy(average, places) or None,
            "gaps": between and [[a, *tidy([average[-1] - average[i], low, high], places)] for i, (a, low, high) in enumerate(zip(names, *between))]}


def crowd(t: Table, temperature: np.ndarray, rain: np.ndarray) -> dict:
    """The crowd bets on the evening and on the day's rain, one day ahead, and only live runs face it. It has some help:
    a bet can be placed until midnight in India, some twelve hours after the runs that it is set against came out."""
    day = np.arange(t.runs) + 1
    evening = np.abs(np.concatenate([temperature[:, :, :, 0, 1], t.bets[None, :, day, 1]]) - t.truth[:, day, 1])
    wet = (np.concatenate([rain[:, :, :, 0], t.bets[None, :, day, 2]]) - t.wet[:, day]) ** 2
    return {"bets": int(np.nansum(t.bets[:, :, 0])), "temperature": crowd_of(evening[:, :, t.live], TEMPERATURE, 4), "rain": crowd_of(wet[:, :, t.live], RAIN, 5)}


def likeness(temperature: np.ndarray, runs: np.ndarray) -> dict:
    """How far apart the weather models are, whatever then happened, for each lead: `apart` is the average gap between any two,
    and `at` lays them out on a flat map, on which models that say the same are near each other (classical scaling, on the root
    of the mean squared gap). `kept` is the share of the whole that a flat map can show."""
    out = {"names": ALIKE, "apart": [], "at": [], "kept": []}
    every = temperature[[TEMPERATURE.index(name) for name in ALIKE]][:, :, runs]
    for lead in range(LEADS):
        x = every[:, :, :, lead].reshape(len(ALIKE), -1)
        x = x[:, ~np.isnan(x).any(axis=0)]
        if x.shape[1] < FEWEST_DAYS:
            for key in ("apart", "at", "kept"):
                out[key].append(None)
            continue
        gaps = x[:, None] - x
        level = np.eye(len(x)) - 1 / len(x)
        size, way = np.linalg.eigh(-level @ (gaps ** 2).mean(axis=2) @ level / 2)
        at = way[:, :-3:-1] * np.sqrt(np.maximum(size[:-3:-1], 0))
        # A map can be turned over without a change, so the first model is always at the left and above.
        at *= np.where(at[0] > 0, -1, 1)
        out["apart"].append(tidy(np.abs(gaps).mean(axis=2), 2))
        out["at"].append(tidy(at, 2))
        out["kept"].append(tidy(size[-2:].sum() / size[size > 0].sum(), 2))
    return out


def periods(t: Table) -> tuple[tuple[str, np.ndarray], ...]:
    """Which runs were replayed, and which were live."""
    return ("replayed", ~t.live & (np.arange(t.runs) >= t.index(REPLAYED_FROM))), ("live", t.live)


def league(t: Table) -> dict:
    """Everything the Board shows, for both periods, and the crowd's own small table."""
    temperature, rain = said(t)
    out = {"v": 1, "temperature": {}, "rain": {}, "band": {}}
    for period, runs in periods(t):
        out["temperature"][period] = {}
        for judge, truth in (("airport", t.truth), ("analysis", t.analysis)):
            happened = correct.at_target(t, truth)
            loss = fair(np.abs(temperature - happened))[:, :, runs]
            out["temperature"][period][judge] = {"forecasters": TEMPERATURE} | table_of(loss, TEMPERATURE, 4) | {"cities": cities_of(loss, TEMPERATURE, 3)}
        wet = correct.at_target(t, t.wet)
        loss = fair((rain - wet) ** 2)[:, :, runs]
        curves = {}
        for name in CURVES:
            curves[name] = []
            for lead in range(LEADS):
                use = ~np.isnan(loss[0, :, :, lead])
                got = reliability(rain[RAIN.index(name)][:, runs][:, :, lead][use], wet[:, runs][:, :, lead][use]) if use.any() else None
                curves[name].append(got and {k: tidy(v, 4) for k, v in got.items()})
        out["rain"][period] = {"forecasters": RAIN} | table_of(loss[..., None], RAIN, 5) | {"cities": cities_of(loss[..., None], RAIN, 4), "curves": curves}
        out["band"][period] = band_of(t, correct.at_target(t, t.truth), runs)
    return out | {"alike": likeness(temperature, np.arange(t.runs) >= t.index(REPLAYED_FROM)), "crowd": crowd(t, temperature, rain)}
