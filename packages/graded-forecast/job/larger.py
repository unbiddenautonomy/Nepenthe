"""Our larger models. They hear all seven weather models and are told every engineered feature in `clever.py`.

`blend` is the plain average of the seven, each with its own average miss of the last 30 days taken off. `grove` is a large set of
boosted trees, `net` a neural network, and `team` the average of those two, which has done best in the replays. Like
`correct.py`, nothing here reads an outcome that was not known.
"""
import warnings

import numpy as np

from . import correct
from .clever import Told, average
from .places import PLACES
from .table import KNOWN_AFTER, Table

HIDDEN, ROUNDS, BATCH, SPEED, SOFT, FADE, NETS = (64, 32), 12, 512, 0.004, 0.5, 1e-4, 2
WIDEST = 6                                   # no input is told as further from its middle than this many of its usual sizes


def lesson(t: Table, told: Told, month: int) -> tuple[np.ndarray, np.ndarray]:
    """What was known before a month began: the inputs, and by how much the average of the weather models then missed."""
    miss = correct.at_target(t, t.truth) - told.base
    use = correct.known_before(t, month, KNOWN_AFTER) & ~np.isnan(miss)
    return told.x[use], miss[use]


def fit_grove(t: Table, told: Told, month: int):
    import lightgbm
    x, y = lesson(t, told, month)
    return lightgbm.train(correct.TREES, lightgbm.Dataset(x, y, feature_name=told.names), correct.TREES_ROUNDS)


# --- The neural network -------------------------------------------------------------------------------------------------
def plain(x: np.ndarray, names: list[str], middle: np.ndarray, size: np.ndarray) -> np.ndarray:
    """The inputs as the network takes them: each in its own usual size, 0 where it is missing, and one column for each city."""
    place = names.index("place")
    amounts = np.clip((np.delete(x, place, axis=1) - middle) / size, -WIDEST, WIDEST)
    return np.concatenate([np.nan_to_num(amounts), np.eye(len(PLACES))[x[:, place].astype(int)]], axis=1).astype(np.float32)


def speak(weights: list[np.ndarray], x: np.ndarray) -> np.ndarray:
    a, a0, b, b0, c, c0 = weights
    return (np.tanh(np.tanh(x @ a + a0) @ b + b0) @ c + c0)[:, 0]


def train(x: np.ndarray, y: np.ndarray, seed: int) -> list[np.ndarray]:
    """Two hidden layers, taught by Adam a few hundred forecasts at a time, more slowly towards the end. Small misses count
    by their square and large ones by their size, so that a few wild readings do not pull it about."""
    dice, (one, two) = np.random.default_rng(seed), HIDDEN
    wide = lambda rows, columns: dice.standard_normal((rows, columns)) / np.sqrt(rows)
    w = [np.asarray(a, dtype=np.float32) for a in (wide(x.shape[1], one), np.zeros(one), wide(one, two), np.zeros(two), np.zeros((two, 1)), [np.median(y)])]
    slow, square = ([np.zeros_like(a) for a in w] for _ in range(2))
    steps, step = -(-len(x) // BATCH) * ROUNDS, 0
    for _ in range(ROUNDS):
        order = dice.permutation(len(x))
        for start in range(0, len(x), BATCH):
            rows = order[start:start + BATCH]
            first = np.tanh(x[rows] @ w[0] + w[1])
            second = np.tanh(first @ w[2] + w[3])
            push = np.clip(((second @ w[4] + w[5])[:, 0] - y[rows]) / SOFT, -1, 1)[:, None].astype(np.float32) / len(rows)
            back2 = (push @ w[4].T) * (1 - second * second)
            back1 = (back2 @ w[2].T) * (1 - first * first)
            step += 1
            speed = SPEED * (1 + np.cos(np.pi * step / steps)) / 2
            for k, g in enumerate((x[rows].T @ back1, back1.sum(0), first.T @ back2, back2.sum(0), second.T @ push, push.sum(0))):
                slow[k] = 0.9 * slow[k] + 0.1 * g
                square[k] = 0.999 * square[k] + 0.001 * g * g
                w[k] = (w[k] - speed * (slow[k] / (1 - 0.9 ** step) / (np.sqrt(square[k] / (1 - 0.999 ** step)) + 1e-8) + FADE * w[k])).astype(np.float32)
    return w


def fit_net(t: Table, told: Told, month: int) -> dict:
    x, y = lesson(t, told, month)
    amounts = np.delete(x, told.names.index("place"), axis=1)
    with warnings.catch_warnings():             # in a short history a whole column can be missing
        warnings.simplefilter("ignore", RuntimeWarning)
        middle, size = np.nan_to_num(np.nanmean(amounts, axis=0)), np.nan_to_num(np.nanstd(amounts, axis=0))
    size[size == 0] = 1
    ready = plain(x, told.names, middle, size)
    return {"names": told.names, "middle": middle, "size": size, "nets": [train(ready, y.astype(np.float32), seed) for seed in range(1, NETS + 1)]}


# --- What they say ------------------------------------------------------------------------------------------------------
def fixed(t: Table) -> np.ndarray:
    """Each weather model with its own average miss of the last 30 days taken off, in the order of `WEATHER`."""
    models = t.weather
    return np.stack([models[..., i] + correct.recent_error(t, models[..., i], correct.MONTH) for i in range(models.shape[-1])], axis=-1)


def say(t: Table, told: Told, grove, net: dict, runs: slice) -> dict[str, np.ndarray]:
    """What each of the four says for some runs [place, run, lead, slot]."""
    base, x = told.base[:, runs], told.x[:, runs]
    there, out = ~np.isnan(base), {name: np.full(base.shape, np.nan) for name in ("grove", "net")}
    if there.any():
        out["grove"][there] = base[there] + grove.predict(x[there])
        ready = plain(x[there], net["names"], net["middle"], net["size"])
        out["net"][there] = base[there] + np.mean([speak(w, ready) for w in net["nets"]], axis=0)
    return {"blend": average(fixed(t)[:, runs]), **out, "team": (out["grove"] + out["net"]) / 2}
