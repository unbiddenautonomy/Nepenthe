"""The watchdog, on a made-up history of two winters."""
import json

import pandas as pd
import pytest

from job import watch
from job.archive import Archive
from job.places import PLACES

DAYS = pd.date_range("2025-11-20", "2026-12-20").as_unit("us")


@pytest.fixture
def archive(tmp_path):
    """The physics model is always 1 °C out, give or take a tenth, and the AI model as well until its last week."""
    history = tmp_path / "history"
    history.mkdir()
    fields, truth, chances = [], [], []
    for day in DAYS:
        for p in PLACES:
            truth.append((p.id, day, 20.0, 25.0, 24, int(day.day % 2)))
            for model in ("ifs", "aifs"):
                out = 1 + day.day % 3 / 10 + (3 if model == "aifs" and day > pd.Timestamp("2026-12-12") else 0)
                fields += [(day, p.id, model, "2t", 24, 20 + out), (day, p.id, model, "2t", 36, 25 - out)]
            chances.append((day, p.id, 1, 50.0))
    pd.DataFrame(fields, columns=["run", "id", "model", "param", "step", "v"]).to_parquet(history / "forecasts.parquet")
    pd.DataFrame(truth, columns=["id", "day", "am", "pm", "hours", "wet"]).astype({"wet": "Int16"}).to_parquet(history / "airports.parquet")
    pd.DataFrame(chances, columns=["run", "id", "lead", "chance_over_1mm"]).to_parquet(history / "rain-chance.parquet")
    pd.DataFrame([(d, m, "google", 4 + (d >= pd.Timestamp("2026-05-13"))) for d in DAYS for m in ("ai", "physics")],
                 columns=["run", "model", "host", "version"]).to_parquet(history / "runs.parquet")
    (history / "about.json").write_text(json.dumps({"last_run": "2026-12-20", "last_day": "2026-12-20"}))
    return Archive(tmp_path)


def test_a_forecaster_with_a_strange_week_is_named_and_the_others_are_not(archive):
    odd = watch.strange(archive)
    assert [(o["name"], o["week_to"]) for o in odd] == [("ai", "2026-12-20")]
    assert odd[0]["miss"] > 3 > odd[0]["usual"][1]


def test_the_date_of_each_new_version_is_kept(archive):
    assert watch.versions(archive)["ai"] == [["2025-11-20", 4], ["2026-05-13", 5]]


def test_the_status_reads_as_words(archive):
    from datetime import datetime, timezone
    status = watch.status(archive, datetime(2026, 12, 21, 1, 17, tzinfo=timezone.utc), ["Google lacks a field"], [])
    assert status["newest"] == {"run": "2026-12-20", "run_hours": 25.3, "graded": "2026-12-20", "final": "2026-12-20"}
    assert status["faults"] == [] and status["missed"] == [] and len(status["notes"]) == 2
    words = watch.in_words(status, [])
    assert "Nothing was missing" in words and "Google lacks a field" in words
    assert watch.status(archive, datetime(2026, 12, 21, 13, 47, tzinfo=timezone.utc), [], [])["faults"]
