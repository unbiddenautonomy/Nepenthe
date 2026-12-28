"""Our corrections: what the two models' own past misses say about their next forecast.

Everything here is a plain function of a table and of a run or a month. It reads no outcome that was not known when that
run came out, or before that month began, and a test shuffles all the later ones to prove it.
"""
import numpy as np

from .table import KNOWN_AFTER, LEADS, PLACES, RAINY, Table

WEEK, MONTH = 7, 30                 # days that a model's recent error is averaged over
LOOK_BACK = np.array([3 if p.live else 7 for p in PLACES])    # how old, in days, "the last known reading" may be
FEWEST_ROWS = 60                    # for a fit of one city, hour and lead
BAND_DAYS, BAND_FEWEST = 90, 30     # known misses that the band is read from
COVER, PACE = 0.8, 0.005            # the band should hold four outcomes in five, and moves by this much of each surprise
RIDGE = 0.001
TREES = {"objective": "l1", "learning_rate": 0.04, "num_leaves": 31, "min_data_in_leaf": 60, "bagging_fraction": 0.8,
         "bagging_freq": 1, "feature_fraction": 0.8, "seed": 1, "deterministic": True, "force_row_wise": True, "verbosity": -1}
TREES_ROUNDS = 400
RAIN_TREES = TREES | {"objective": "binary", "learning_rate": 0.03, "num_leaves": 15, "min_data_in_leaf": 100}
RAIN_TREES_ROUNDS = 250


def season(t: Table) -> np.ndarray:
    """The sine and cosine of each target day's place in the year [run, lead, 2]."""
    of_day = np.array([t.day(d).timetuple().tm_yday for d in range(t.runs + LEADS)]) * 2 * np.pi / 365.25
    target = np.arange(t.runs)[:, None] + np.arange(1, LEADS + 1)
    return np.stack([np.sin(of_day[target]), np.cos(of_day[target])], axis=2)


def at_target(t: Table, outcome: np.ndarray) -> np.ndarray:
    """What happened on the day that each forecast was for: [place, run, lead, ...] from [place, day, ...]."""
    return outcome[:, np.arange(t.runs)[:, None] + np.arange(1, LEADS + 1)]


def known_before(t: Table, run: int, after: np.ndarray) -> np.ndarray:
    """Whether the outcome of each forecast was known before a run's own day began [place, run, lead, ...]."""
    target = np.arange(t.runs)[:, None] + np.arange(1, LEADS + 1)
    return target[None, :, :, None] + after[:, None, None, :] < run


def recent_error(t: Table, model: np.ndarray, days: int) -> np.ndarray:
    """A model's average error over the last days whose outcome was known at each run [place, run, lead, slot]. It wants a
    third of those days, and three at the least."""
    out, runs = np.full(model.shape, np.nan), np.arange(t.runs)
    for lead in range(1, LEADS + 1):
        # The errors by the day that the forecast was for, summed from the start, with a zero in front.
        error = t.truth[:, lead:t.runs + lead] - model[:, :, lead - 1]
        there = ~np.isnan(error)
        zero = np.zeros((len(PLACES), 1, 2))
        total = np.concatenate([zero, np.cumsum(np.where(there, error, 0), axis=1)], axis=1)
        count = np.concatenate([zero, np.cumsum(there, axis=1)], axis=1)
        for s in range(2):
            # Forecasts are in order of their run, so the last with a known outcome was made this many runs ago.
            end = np.clip(runs[None] - KNOWN_AFTER[:, s, None] - lead + 1, 0, None)
            start, n = np.clip(end - days, 0, None), np.arange(len(PLACES))[:, None]
            many = count[n, end, s] - count[n, start, s]
            with np.errstate(invalid="ignore", divide="ignore"):
                mean = (total[n, end, s] - total[n, start, s]) / many
            out[:, :, lead - 1, s] = np.where(many >= max(3, days // 3), mean, np.nan)
    return out


def last_known(t: Table, outcome: np.ndarray, after: np.ndarray, look_back=LOOK_BACK) -> np.ndarray:
    """The last outcome that was known at each run, unless it is too old to stand for yesterday [place, run, ...]."""
    out = np.full((len(PLACES), t.runs, outcome.shape[2]), np.nan)
    for n in range(len(PLACES)):
        for s in range(outcome.shape[2]):
            for back in reversed(range(look_back[n])):
                at = np.arange(t.runs) - after[n, s] - back
                value = np.where(at >= 0, outcome[n, np.clip(at, 0, None), s], np.nan)
                out[n, :, s] = np.where(np.isnan(value), out[n, :, s], value)
    return out


# --- Temperature --------------------------------------------------------------------------------------------------------
def running(t: Table) -> np.ndarray:
    """The AI model plus its average error over the last 30 known days."""
    return t.ai + recent_error(t, t.ai, MONTH)


def line_inputs(t: Table) -> np.ndarray:
    year = np.broadcast_to(season(t)[None, :, :, None], (*t.ai.shape, 2))
    return np.concatenate([np.ones((*t.ai.shape, 1)), t.physics[..., None], t.ai[..., None], year], axis=4)


def fit_line(t: Table, month: int) -> np.ndarray:
    """Least squares on both models and the season, for each city, lead and hour, on all that was known before a month
    began [place, lead, slot, 5]. NaN where there is too little to learn from."""
    x, y = line_inputs(t), at_target(t, t.truth)
    use = known_before(t, month, KNOWN_AFTER) & ~np.isnan(y) & ~np.isnan(x).any(axis=4)
    out = np.full((len(PLACES), LEADS, 2, 5), np.nan)
    for n, lead, s in np.ndindex(out.shape[:3]):
        rows = use[n, :, lead, s]
        if rows.sum() >= FEWEST_ROWS:
            a, b = x[n, rows, lead, s], y[n, rows, lead, s]
            out[n, lead, s] = np.linalg.solve(a.T @ a + RIDGE * np.eye(5), a.T @ b)
    return out


def line(t: Table, fit: np.ndarray, runs: slice) -> np.ndarray:
    return np.einsum("nrlsk,nlsk->nrls", line_inputs(t)[:, runs], fit)


NAMES = ["physics", "ai", "difference", "physics_7", "physics_30", "ai_7", "ai_30", "same", "lead", "sine", "cosine", "place", "evening"]
RECENT = NAMES[3:7]


def tree_inputs(t: Table) -> np.ndarray:
    """The thirteen things the trees are told [place, run, lead, slot, 13]. They are rounded to thousandths, so that the
    page can tell the same trees the same things and come to the same number."""
    shape = t.ai.shape
    year, wide = season(t), lambda a: np.broadcast_to(a, shape)
    return np.round(np.stack([
        t.physics, t.ai, t.physics - t.ai,
        recent_error(t, t.physics, WEEK), recent_error(t, t.physics, MONTH), recent_error(t, t.ai, WEEK), recent_error(t, t.ai, MONTH),
        wide(last_known(t, t.truth, KNOWN_AFTER)[:, :, None]), wide(np.arange(1, LEADS + 1)[:, None]),
        wide(year[None, :, :, None, 0]), wide(year[None, :, :, None, 1]), wide(np.arange(len(PLACES))[:, None, None, None]), wide(np.arange(2)),
    ], axis=4), 3)


def fit_trees(t: Table, x: np.ndarray, month: int):
    """One model for all cities. It learns the gap between what happened and the two models' average."""
    import lightgbm
    y = at_target(t, t.truth) - (t.physics + t.ai) / 2
    use = known_before(t, month, KNOWN_AFTER) & ~np.isnan(y)
    return lightgbm.train(TREES, lightgbm.Dataset(x[use], y[use], feature_name=NAMES), TREES_ROUNDS)


def ours(t: Table, x: np.ndarray, trees, runs: slice) -> np.ndarray:
    middle = ((t.physics + t.ai) / 2)[:, runs]
    out, there = np.full(middle.shape, np.nan), ~np.isnan(middle)
    if there.any():
        out[there] = middle[there] + trees.predict(x[:, runs][there])
    return out


def half_band(t: Table, given: np.ndarray, half: np.ndarray, runs: range) -> None:
    """Writes half the band's width into `half` for some runs, in order [place, run, lead, slot]. It is a quantile of the
    last 90 known misses of our correction. The quantile starts at 0.8, and each known outcome that fell outside the band it
    had been given moves it up, and each that fell inside moves it down (Gibbs and Candès, 2021). Nothing is kept from run
    to run: it is all worked out again from the forecasts and bands that were given."""
    miss = np.abs(at_target(t, t.truth) - given)
    for n, lead, s in np.ndindex(len(PLACES), LEADS, 2):
        made = np.flatnonzero(~np.isnan(miss[n, :, lead, s]))              # the runs whose outcome is there
        sizes, bands = miss[n, made, lead, s], half[n, :, lead, s]
        for r in runs:
            known = np.searchsorted(made, r - KNOWN_AFTER[n, s] - (lead + 1), side="right")
            if known < BAND_FEWEST or np.isnan(given[n, r, lead, s]):
                bands[r] = np.nan
                continue
            had = bands[made[:known]]
            banded = ~np.isnan(had)
            surprise = (sizes[:known][banded] > had[banded]).sum() - (1 - COVER) * banded.sum()
            bands[r] = round(float(np.quantile(sizes[max(0, known - BAND_DAYS):known], np.clip(COVER + PACE * surprise, 0, 1))), 2)


# --- Rain ---------------------------------------------------------------------------------------------------------------
RAIN_AFTER = KNOWN_AFTER[:, 1:]


def usual(t: Table, month: int, runs: slice) -> np.ndarray:
    """The share of rainy days within 20 days of this date, in all that was known before a month began [place, run, lead]."""
    of_year = np.array([t.day(d).timetuple().tm_yday for d in range(t.runs + LEADS)])
    learnt = np.arange(t.runs + LEADS)[None] + RAIN_AFTER < month
    wet = np.where(learnt, t.wet, np.nan)
    share = np.full((len(PLACES), 367), np.nan)
    for day in range(1, 367):
        apart = np.abs(of_year - day)
        near = wet[:, (apart <= 20) | (apart >= 345)]
        with np.errstate(invalid="ignore", divide="ignore"):
            share[:, day] = np.nansum(near, axis=1) / (~np.isnan(near)).sum(axis=1)
    return share[:, of_year[(np.arange(t.runs)[:, None] + np.arange(1, LEADS + 1))[runs]]]


def rain_inputs(t: Table) -> np.ndarray:
    year = np.broadcast_to(season(t)[None], (*t.chance.shape, 2))
    return np.concatenate([np.ones((*t.chance.shape, 1)), np.sqrt(t.physics_mm)[..., None], np.sqrt(t.ai_mm)[..., None], t.chance[..., None], year], axis=3)


def logistic(x: np.ndarray, y: np.ndarray, rounds: int = 50) -> np.ndarray:
    """A logistic fit with half the squared size of the weights added, except the first, which is the constant."""
    w, hold = np.zeros(x.shape[1]), np.eye(x.shape[1])
    hold[0, 0] = 0
    for _ in range(rounds):
        p = 1 / (1 + np.exp(-x @ w))
        step = np.linalg.solve((x * (p * (1 - p))[:, None]).T @ x + hold, x.T @ (p - y) + hold @ w)
        w = w - step
        if np.abs(step).max() < 1e-9:
            break
    return w


def fit_rain(t: Table, month: int) -> np.ndarray:
    """One logistic fit for each rain city and lead [place, lead, 6]."""
    x, y = rain_inputs(t), at_target(t, t.wet)
    use = known_before(t, month, RAIN_AFTER)[..., 0] & ~np.isnan(y) & ~np.isnan(x).any(axis=3)
    out = np.full((len(PLACES), LEADS, 6), np.nan)
    for n, lead in np.ndindex(out.shape[:2]):
        rows = use[n, :, lead]
        if rows.sum() >= FEWEST_ROWS and 0 < y[n, rows, lead].mean() < 1:
            out[n, lead] = logistic(x[n, rows, lead], y[n, rows, lead])
    return out


def rain_ours(t: Table, fit: np.ndarray, runs: slice) -> np.ndarray:
    return 1 / (1 + np.exp(-np.einsum("nrlk,nlk->nrl", rain_inputs(t)[:, runs], fit)))


RAIN_NAMES = ["physics_root", "ai_root", "ensemble", "sine", "cosine", "lead", "place", "same"]


def rain_tree_inputs(t: Table) -> np.ndarray:
    """The eight things the rain trees are told, in thousandths too [place, run, lead, 8]."""
    wide = lambda a: np.broadcast_to(a, t.chance.shape)[..., None]
    same = last_known(t, t.wet[..., None], RAIN_AFTER)
    return np.round(np.concatenate([rain_inputs(t)[..., 1:], wide(np.arange(1, LEADS + 1)), wide(np.arange(len(PLACES))[:, None, None]), wide(same)], axis=3), 3)


def fit_rain_trees(t: Table, x: np.ndarray, month: int):
    import lightgbm
    y = at_target(t, t.wet)
    use = known_before(t, month, RAIN_AFTER)[..., 0] & ~np.isnan(y) & ~np.isnan(x[..., :5]).any(axis=3)
    return lightgbm.train(RAIN_TREES, lightgbm.Dataset(x[use], y[use], feature_name=RAIN_NAMES), RAIN_TREES_ROUNDS)


def rain_trees(t: Table, x: np.ndarray, trees, runs: slice) -> np.ndarray:
    x = x[:, runs]
    out, there = np.full(x.shape[:3], np.nan), RAINY[:, None, None] & ~np.isnan(x[..., :5]).any(axis=3)
    if there.any():
        out[there] = trees.predict(x[there])
    return out
