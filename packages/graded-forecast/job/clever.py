"""What our larger models are told: engineered features, all made from the seven weather models' forecasts and from their past
misses at each city's airport.

Everything rests on the plain average of the weather models. A `miss` is what the airport read less that average. No feature
looks at an outcome that was not known when its run came out. `core/features.ts` makes the same numbers in the browser, and
a test compares the two.
"""
from dataclasses import dataclass

import numpy as np

from . import correct
from .places import PLACES
from .table import KNOWN_AFTER, LEADS, WEATHER, Table

LONG = 30                           # days of misses that are looked back on
NEAREST, ALIKE = 3, 10              # neighbouring cities, and days like this one
HALF_LIFE = 4                       # days after which a miss counts for half as much, in the fading average
KIN = 45                            # days either side of a date that count as its season, when days like it are looked for


# These come from what had been read by then. The rest can be made again from the forecasts alone.
FROM_READINGS = ("lag_1", "lag_2", "lag_3", "week", "month", "fading", "momentum", "swing", "other_hour", "neighbours", "alike", "last_year", "jump", "trend")


@dataclass
class Told:
    names: list[str]
    x: np.ndarray                   # [place, run, lead, slot, feature]
    base: np.ndarray                # °C [place, run, lead, slot]


def average(models: np.ndarray) -> np.ndarray:
    """The plain average of the models that are there [..., model]. NaN where fewer than two are."""
    there = ~np.isnan(models)
    many = there.sum(axis=-1)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(many >= min(2, models.shape[-1]), np.where(there, models, 0).sum(axis=-1) / many, np.nan)


def recent(miss: np.ndarray, days: int = LONG) -> np.ndarray:
    """The last misses known at each run, the newest first [place, run, lead, slot, days ago]."""
    runs, out = miss.shape[1], np.full((*miss.shape, days), np.nan)
    for n, lead, s in np.ndindex(len(PLACES), LEADS, 2):
        late = KNOWN_AFTER[n, s] + lead + 1
        for ago in range(days):
            if (gone := late + ago) < runs:
                out[n, gone:, lead, s, ago] = miss[n, :runs - gone, lead, s]
    return out


def mean(last: np.ndarray, fewest: int, weight=None) -> np.ndarray:
    there = ~np.isnan(last)
    weight = there * (1.0 if weight is None else weight)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(there.sum(axis=-1) >= fewest, (np.where(there, last, 0) * weight).sum(axis=-1) / weight.sum(axis=-1), np.nan)


def nth(last: np.ndarray, n: int) -> np.ndarray:
    """The nth miss that is there, counted from the newest."""
    count = np.cumsum(~np.isnan(last), axis=-1)
    at = (count >= n).argmax(axis=-1)
    return np.where(count[..., -1] >= n, np.take_along_axis(last, at[..., None], axis=-1)[..., 0], np.nan)


def spread(last: np.ndarray, fewest: int) -> np.ndarray:
    middle = mean(last, fewest)
    return np.sqrt(mean((last - middle[..., None]) ** 2, fewest))


def neighbours() -> np.ndarray:
    """The nearest other cities of each [place, NEAREST]."""
    lat, lon = (np.radians([getattr(p, a) for p in PLACES]) for a in ("lat", "lon"))
    far = np.sin((lat[:, None] - lat) / 2) ** 2 + np.cos(lat[:, None]) * np.cos(lat) * np.sin((lon[:, None] - lon) / 2) ** 2
    return np.argsort(far, axis=1, kind="stable")[:, 1:NEAREST + 1]


def alike(miss: np.ndarray, traits: np.ndarray, runs_from: int = 0) -> np.ndarray:
    """The average miss on the ten known days whose forecast was most like this one, in the same city and season. How alike
    two forecasts are is the sum of the squared gaps between their traits, each in its own usual size [..., trait]. It takes
    long, so a caller that wants the newest runs only says from which one on."""
    out, runs = np.full(miss.shape, np.nan), miss.shape[1]
    apart = np.abs(np.arange(runs)[:, None] - np.arange(runs)) % 365.25
    kin = np.minimum(apart, 365.25 - apart) <= KIN                                  # [run, earlier run]
    for n, lead, s in np.ndindex(len(PLACES), LEADS, 2):
        late, m, t = KNOWN_AFTER[n, s] + lead + 1, miss[n, :, lead, s], traits[n, :, lead, s]
        use = np.flatnonzero(~np.isnan(m) & ~np.isnan(t).any(axis=1))
        ask = np.flatnonzero(~np.isnan(t).any(axis=1))
        ask = ask[ask >= runs_from]
        if len(use) < ALIKE or not len(ask):
            continue
        far = ((t[ask, None] - t[None, use]) ** 2).sum(axis=2)
        far[~kin[np.ix_(ask, use)] | (use[None] + late > ask[:, None])] = np.inf
        near = np.argpartition(far, ALIKE - 1, axis=1)[:, :ALIKE]
        good = np.isfinite(np.take_along_axis(far, near, axis=1))
        out[n, ask, lead, s] = np.where(good.all(axis=1), m[use][near].mean(axis=1), np.nan)
    return out


def last_year(miss: np.ndarray, days: int = 10) -> np.ndarray:
    """The average miss a year ago, over ten days either side of the date."""
    out = np.full((*miss.shape, 2 * days + 1), np.nan)
    for k in range(-days, days + 1):
        if (ago := 365 + k) < miss.shape[1]:
            out[:, ago:, ..., k + days] = miss[:, :-ago]
    return mean(out, 5)


TRAIT_SIZE = (4.0, 1.0, 4.0, 4.0)   # °C: the usual size of a gap in the average, the spread, the day's range and the jump


def told(t: Table, runs_from: int = 0) -> Told:
    """Everything for every run. Runs before `runs_from` lack the average miss on days alike."""
    models, names = t.weather, WEATHER
    base = average(models)
    truth = correct.at_target(t, t.truth)
    last = recent(truth - base)
    newest = mean(last[..., :3], 1)
    week, month = mean(last[..., :7], 3), mean(last, 10)
    read = correct.last_known(t, t.truth, KNOWN_AFTER)[:, :, None]                    # [place, run, 1, slot]
    before = np.full(read.shape, np.nan)
    before[:, 3:] = read[:, :-3]
    earlier = np.full(base.shape, np.nan)                                             # yesterday's forecast for the same day
    earlier[:, 1:, :-1] = base[:, :-1, 1:]
    year, miss = correct.season(t), truth - base
    models_apart, day_range = spread(models, 2), np.broadcast_to((base[..., 1] - base[..., 0])[..., None], base.shape)
    jump = base - read
    traits = np.stack([base, models_apart, day_range, jump], axis=-1) / TRAIT_SIZE
    wide = lambda a: np.broadcast_to(a, base.shape)
    of_place = lambda get: wide(np.array([get(p) for p in PLACES], dtype=float)[:, None, None, None])
    rain = np.sqrt(np.maximum((t.physics_mm + t.ai_mm) / 2, 0))[..., None]
    columns = {
        "average": base, **{name: models[..., i] - base for i, name in enumerate(names)}, "spread": models_apart,
        "lag_1": nth(last[..., :5], 1), "lag_2": nth(last[..., :6], 2), "lag_3": nth(last[..., :7], 3),
        "week": week, "month": month, "fading": mean(last, 3, 0.5 ** (np.arange(LONG) / HALF_LIFE)),
        "momentum": week - month, "swing": spread(last[..., :14], 5), "other_hour": newest[..., ::-1], "neighbours": mean(np.moveaxis(newest[neighbours()], 1, -1), 1),
        "alike": alike(miss, traits, runs_from), "last_year": last_year(miss),
        "jump": jump, "trend": wide(read - before), "revision": base - earlier, "range": day_range,
        "rain": wide(rain), "chance": wide(t.chance[..., None]),
        "sine": wide(year[None, :, :, None, 0]), "cosine": wide(year[None, :, :, None, 1]),
        "latitude": of_place(lambda p: p.lat), "longitude": of_place(lambda p: p.lon), "height": of_place(lambda p: p.elev),
        "place": wide(np.arange(len(PLACES), dtype=float)[:, None, None, None]), "evening": wide(np.arange(2.0)), "lead": wide(np.arange(1.0, LEADS + 1)[:, None]),
    }
    return Told(list(columns), np.stack([np.round(c, 3) for c in columns.values()], axis=-1), base)
