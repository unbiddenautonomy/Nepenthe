"""Writes tests/fixtures/rliable.json: the authors' own library on made-up scores, for the Board's statistics to match.

    python3 -m venv somewhere && somewhere/bin/pip install rliable==1.2.0 "pandas<3"
    somewhere/bin/python tools/swarm/rliable-fixture.py
"""
import json
from importlib.metadata import version
from pathlib import Path

import numpy as np
from rliable import library, metrics

rng = np.random.RandomState(7)
# 20 runs of 6 creatures: most walk, each creature has its own usual distance, and a few runs never get up.
scores = np.round(rng.normal([9.8, 6.8, 8.0, 7.9, 11.7, 6.4], [1.2, 1.9, 1.5, 0.8, 1.0, 2.4], (20, 6)) * (rng.uniform(size=(20, 6)) > 0.08), 3)
marks = [0.0, 2.5, 5.0, 7.5, 10.0]


def interval(data, times):
    points, spread = library.get_interval_estimates({"it": data}, lambda x: np.array([metrics.aggregate_iqm(x)]), reps=times, random_state=np.random.RandomState(1))
    return {"mean": float(points["it"][0]), "low": float(spread["it"][0][0]), "high": float(spread["it"][1][0])}


profile, _ = library.create_performance_profile({"it": scores}, np.array(marks), reps=10)
fixture = {
    "made_by": f"rliable {version('rliable')}, arch {version('arch')}, numpy {version('numpy')}, 50,000 resamples",
    "scores": scores.T.tolist(),
    "all": interval(scores, 50_000),
    "one": interval(scores[:, 5:6], 50_000),
    "marks": marks,
    "profile": [float(v) for v in profile["it"]],
}
path = Path(__file__).resolve().parents[2] / "packages/swarm-school/tests/fixtures/rliable.json"
path.write_text(json.dumps(fixture, indent=1) + "\n")
print({k: v for k, v in fixture.items() if k != "scores"})
