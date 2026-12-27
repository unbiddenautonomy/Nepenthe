"""The workshop's one file: what a visitor's own browser needs to make the features and to train a model on them.

It holds what the airports read, and what all seven weather models said of the next day and the day after, for every city. Three
stretches of time are kept apart: the first is for learning, the second for practice, and the last for the exam.
"""
from datetime import date

import numpy as np

from .table import SLOTS, WEATHER, Table

PRACTICE, EXAM = date(2025, 6, 1), date(2026, 6, 1)
TENTHS, THOUSANDTHS, MISSING = 10, 1000, -32768


def columns(t: Table) -> list[tuple[str, int, np.ndarray]]:
    """Each column of a city's part: its name, by what its whole numbers are to be divided, and its values [place, run]."""
    out = [(f"airport_{slot}", TENTHS, t.truth[:, :t.runs, s]) for s, slot in enumerate(SLOTS)]
    out += [(f"{name}_{slot}_{lead}", TENTHS, t.weather[:, :, lead - 1, s, i]) for i, name in enumerate(WEATHER) for s, slot in enumerate(SLOTS) for lead in (1, 2)]
    return out + [("rain_root", THOUSANDTHS, np.sqrt(np.maximum((t.physics_mm + t.ai_mm) / 2, 0))[:, :, 0]), ("chance", 100, t.chance[:, :, 0])]


def files(t: Table) -> dict[str, dict | bytes]:
    parts = columns(t)
    values = np.stack([np.round(a * by) for _, by, a in parts], axis=1)             # [place, column, run]
    whole = np.where(np.isnan(values), MISSING, values).astype("<i2")
    about = {"v": 1, "first": str(t.first), "days": t.runs, "missing": MISSING, "practice": str(PRACTICE), "exam": str(EXAM), "columns": [[name, by] for name, by, _ in parts]}
    return {"workshop.json": about, "workshop.bin": whole.reshape(-1).view(np.uint8).reshape(-1, 2).T.tobytes()}
