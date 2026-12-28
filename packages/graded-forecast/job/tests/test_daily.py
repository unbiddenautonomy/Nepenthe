"""The daily job, in a small made-up world with a clock that the test sets."""
import io
import json
import re
import subprocess
from datetime import date, datetime, timedelta, timezone

import pyarrow as pa
import pyarrow.parquet as parquet
import pytest

from job import airports, daily, grib, rivals, sources, table
from job.airports import Refused, Report
from job.archive import Archive
from job.places import PLACES

UTC = timezone.utc
FIRST = date(2026, 12, 21)          # the first run the job answers for
N = {p.id: n for n, p in enumerate(PLACES)}


def at(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=UTC)


def thermometer(n: int, moment: datetime) -> float:
    """What the airport of a city reads: another whole number each day, and warmer in the evening."""
    return float(10 + n % 5 + moment.day % 7 + (8 if moment.hour >= 6 else 0))


def raining(n: int, moment: datetime) -> bool:
    return (moment.day + n) % 3 == 0 and moment.hour == 9


def text(n: int, moment: datetime) -> str:
    return f"METAR {PLACES[n].icao} {moment:%d%H%M}Z 00000KT 4000 {'-RA' if raining(n, moment) else 'HZ'} 20/10 Q1010 TEMPO 2000 TSRA"


class Copy:
    """A copy of ECMWF's files. Each message is a line of JSON, which the test's own decoder reads."""
    at_once, reads, bytes, refusals = 2, 0, 0, 0

    def __init__(self, name, world):
        self.name, self.world, self.shut, self.lacks = name, world, False, set()

    def get(self, path, start=None, length=None):
        self.reads += 1
        if self.shut:
            raise Refused(f"{self.name} is shut")
        day = date.fromisoformat(path[:8])
        published = datetime(day.year, day.month, day.day, tzinfo=UTC) + timedelta(hours=8 if "/00z/" in path else 19)
        if self.world.clock < published or any(part in path for part in self.lacks) or "aifs/" in path:
            return None
        params = ["tpg1"] if "enfo" in path else ["2t", "tp"]
        steps = [f"{24 * k}-{24 * k + 24}" for k in range(1, 6)] if "enfo" in path else [path.rsplit("-", 3)[1].removesuffix("h")]
        rows, body = [], b""
        for param in params:
            for step in steps:
                message = json.dumps({"param": param, "step": step, "ai": "aifs" in path}).encode()
                rows.append({"param": param, "levtype": "sfc", "step": step, "_offset": len(body), "_length": len(message)})
                body += message
        return "\n".join(map(json.dumps, rows)).encode() if path.endswith(".index") else body[start:start + length]


class Made(daily.World):
    def __init__(self, clock: str):
        self.clock = at(clock)
        self.now = lambda: self.clock
        self.hosts = [Copy("google", self), Copy("amazon", self)]
        self.noaa, self.station_until, self.live_shut, self.station_shift = self, None, False, 0.0
        self.bets = {}
        self.rivals, self.rivals_out, self.rivals_wrong = {"gfs": self, "ai": self}, {name: 9 for name in rivals.RIVALS}, {}

    # NOAA's station files, which end in the middle of `station_until`
    def get(self, path):
        year, _, name = path.split("/")
        n = next(n for n, p in enumerate(PLACES) if p.ghcn in name)
        if self.station_until is None or int(year) > self.station_until.year:
            return None
        kind, rows, moment = ("FM15" if PLACES[n].live else "FM12"), [], self.station_until - timedelta(days=30)
        while moment <= self.station_until:
            if moment.year == int(year):
                rows.append({"DATE": f"{moment:%Y-%m-%dT%H:%M:%S}", "temperature": None if (read := thermometer(n, moment)) is None else read + self.station_shift,
                             "temperature_Quality_Code": "1", "temperature_Report_Type": kind, "REM": text(n, moment)})
            moment += timedelta(minutes=30)
        if not rows:
            return None
        out = io.BytesIO()
        parquet.write_table(pa.Table.from_pylist(rows), out)
        return out.getvalue()

    def crowd(self, day):
        if isinstance(got := self.bets.get(day), Exception):
            raise got
        return got

    def live(self, places, since):
        if self.live_shut:
            raise Refused("The live airport service did not answer")
        hours = [since.replace(minute=0) + timedelta(hours=h) for h in range(int((self.clock - since) / timedelta(hours=1)) + 2)]
        return {p.id: [Report(h, thermometer(N[p.id], h), raining(N[p.id], h)) for h in hours if since <= h <= self.clock] for p in places if p.live}


@pytest.fixture(autouse=True)
def decoder(monkeypatch):
    def decode(message, param, step, day, hour=0):
        m = json.loads(message)
        value = {"2t": 15.0 + m["ai"] + int(step.split("-")[0]) / 24, "tp": int(step.split("-")[0]) / 12, "tpg1": 0.25}[m["param"]]
        return grib.Field([value + n / 100 for n in range(len(PLACES))] if param != "tpg1" else [value] * len(PLACES), 5 if m["ai"] else 161, "K")
    monkeypatch.setattr(grib, "decode", decode)

    def read(hosts, model, day):
        """Warmer by a degree from one model to the next. `rivals_out` is how many hours after its run each one is there."""
        world = hosts["ai"]
        if model in world.rivals_wrong:
            raise world.rivals_wrong[model]
        there = world.clock >= daily.midnight(day) + timedelta(hours=world.rivals_out[model])
        return [[15.0 + rivals.RIVALS.index(model) + step / 24 + n / 100 for n in range(len(PLACES))] for step in rivals.STEPS] if there else None
    monkeypatch.setattr(rivals, "read", read)


@pytest.fixture
def archive(tmp_path):
    root = tmp_path / "archive"
    (root / "history").mkdir(parents=True)
    (root / "history" / "about.json").write_text(json.dumps({"last_run": "2026-12-20", "last_day": "2026-12-19"}))
    return Archive(root)


def job(archive, world, clock=None):
    if clock:
        world.clock = at(clock)
    return daily.run(archive, archive.root.parent / "site", world)


def picture(archive):
    return {str(p.relative_to(archive.root)): p.read_bytes() for p in archive.root.rglob("*") if p.is_file()}


def status(archive):
    return json.loads((archive.root.parent / "site" / "status.json").read_text())


def test_a_run_saves_the_new_forecasts_and_grades_yesterday(archive):
    world = Made("2026-12-21T09:17")
    assert job(archive, world).faults == []
    run = archive.read("runs", FIRST)
    assert (run["saved_at"], run["late"]) == ("2026-12-21T09:17:00Z", False)
    assert run["sources"] == {"physics": {"host": "google", "version": 161}, "ai": {"host": "google", "version": 5}, "ensemble": {"host": "google", "version": 161}}
    assert run["am"]["physics"][0] == [16.0, 17.0, 18.0, 19.0, 20.0]
    assert run["pm"]["ai"][1] == [17.51, 18.51, 19.51, 20.51, 21.51]
    assert run["rain"]["physics_mm"][0] == [2.0] * 5
    assert run["rain"]["ensemble"][29] == [0.25] * 5
    day = archive.read("days", date(2026, 12, 20))
    assert (day["state"], day["am"][0], day["pm"][0], day["hours"][0]) == ("early", thermometer(0, at("2026-12-20T00:00")), thermometer(0, at("2026-12-20T12:00")), 24)
    assert (day["am"][N["jodhpur"]], day["by"][N["jodhpur"]], day["rain"][N["bhopal"]]) == (None, None, None)
    assert day["analysis_am"][0] == 15.0


def test_run_twice_it_changes_nothing_the_second_time(archive):
    world = Made("2026-12-23T09:17")
    world.station_until = at("2026-12-21T19:30")
    job(archive, world)
    before = picture(archive)
    assert job(archive, world, "2026-12-23T13:47").done == []
    assert picture(archive) == before


def test_three_deleted_days_come_back_and_are_marked_late(archive):
    world = Made("2026-12-21T09:17")
    for day in range(21, 27):
        job(archive, world, f"2026-12-{day}T01:17")
        job(archive, world, f"2026-12-{day}T09:17")
    assert [archive.read("runs", d)["late"] for d in archive.all("runs")] == [False] * 6
    for day in (22, 23, 24):
        archive.path("runs", date(2026, 12, day)).unlink()
        archive.path("days", date(2026, 12, day)).unlink()
    job(archive, world, "2026-12-26T13:47")
    assert [archive.read("runs", d)["late"] for d in archive.all("runs")] == [False, True, True, True, False, False]
    assert len(archive.all("days")) == 6
    assert [m["run"][-2:] + m["what"] for m in status(archive)["missed"]] == ["22late", "23late", "24late"]


def test_with_google_shut_it_uses_amazon_and_with_both_shut_the_run_is_missed(archive):
    world = Made("2026-12-21T09:17")
    world.hosts[0].shut = True
    job(archive, world)
    assert archive.read("runs", FIRST)["sources"]["physics"]["host"] == "amazon"
    world.hosts[1].shut = True
    log = job(archive, world, "2026-12-22T13:47")
    assert not archive.has("runs", date(2026, 12, 22))
    assert status(archive)["missed"] == [{"run": "2026-12-22", "what": "missing"}]
    assert log.faults == ["No new run for 36 hours. The newest is 2026-12-21"]


def test_the_first_time_it_goes_back_to_where_the_history_ends(archive):
    world = Made("2027-01-10T09:17")
    world.station_until = at("2027-01-07T19:30")
    job(archive, world)
    assert archive.all("runs") == [FIRST + timedelta(days=n) for n in range(21)]
    assert archive.all("days") == [date(2026, 12, 20) + timedelta(days=n) for n in range(21)]


def test_a_run_with_a_part_missing_waits_for_the_next_look_and_is_then_saved_with_holes(archive):
    world = Made("2026-12-21T09:17")
    for host in world.hosts:
        host.lacks = {"enfo"}
    job(archive, world)
    assert not archive.has("runs", FIRST)
    job(archive, world, "2026-12-21T13:47")
    run = archive.read("runs", FIRST)
    assert (run["late"], run["rain"]["ensemble"][0], run["am"]["ai"][0][0]) == (False, [None] * 5, 17.0)
    assert status(archive)["missed"] == [{"run": "2026-12-21", "what": "parts missing"}]


def test_a_saved_run_is_never_edited(archive):
    job(archive, Made("2026-12-21T09:17"))
    with pytest.raises(FileExistsError):
        archive.save_run(FIRST, {"v": 1})


def test_the_station_file_settles_a_day_and_what_it_moves_is_kept(archive):
    world, day = Made("2026-12-21T01:17"), date(2026, 12, 20)
    job(archive, world)
    assert archive.read("days", day)["state"] == "early"
    world.station_until, world.station_shift = at("2026-12-20T19:30"), 2.0     # the file is cut before the day ends
    job(archive, world, "2026-12-22T01:17")
    assert archive.read("days", day)["state"] == "early"
    world.station_until = at("2026-12-21T19:30")
    log = job(archive, world, "2026-12-23T01:17")
    final = archive.read("days", day)
    assert (final["state"], set(final["by"]), final["am"][0]) == ("final", {"station"}, thermometer(0, at("2026-12-20T00:00")) + 2)
    assert final["am"][N["jodhpur"]] is not None
    assert len(final["moved"]) == 54 and any("delhi on 2026-12-20" in note for note in log.notes)
    assert archive.read("days", date(2026, 12, 21))["state"] == "early"


def test_a_shut_airport_service_leaves_the_day_for_the_station_file(archive):
    world = Made("2026-12-21T09:17")
    world.live_shut = True
    log = job(archive, world)
    assert log.faults == [] and archive.has("runs", FIRST) and archive.all("days") == []
    assert archive.read("runs", FIRST)["am"]["same"][0] == [None] * 5
    world.station_until = at("2026-12-21T19:30")
    job(archive, world, "2026-12-23T09:17")
    assert archive.read("days", date(2026, 12, 20))["state"] == "final"


def test_a_part_that_breaks_never_stops_the_forecasts_from_being_saved(archive, monkeypatch):
    world = Made("2026-12-21T09:17")

    def broken(*asked):
        raise ZeroDivisionError("nobody foresaw this")
    monkeypatch.setattr(airports, "station_rows", broken)
    log = job(archive, world)
    assert archive.has("runs", FIRST) and archive.read("days", date(2026, 12, 20))["state"] == "early"
    assert log.faults == ["Reading the station files broke. ZeroDivisionError: nobody foresaw this"]
    world.live = broken
    log = job(archive, world, "2026-12-22T09:17")
    assert archive.has("runs", date(2026, 12, 22)) and len(log.faults) == 2


def test_the_forecasts_are_saved_before_the_station_files_are_opened(archive, monkeypatch):
    seen = []
    monkeypatch.setattr(airports, "station_rows", lambda *asked: seen.append(archive.has("runs", FIRST)))
    job(archive, Made("2026-12-21T09:17"))
    assert seen and all(seen)


def test_a_reading_that_only_the_live_reports_had_is_kept(archive, monkeypatch):
    world, day, honest = Made("2026-12-21T01:17"), date(2026, 12, 20), thermometer
    job(archive, world)
    monkeypatch.setitem(globals(), "thermometer", lambda n, moment: None if n == 0 and moment.day == 20 else honest(n, moment))
    world.station_until = at("2026-12-21T19:30")
    job(archive, world, "2026-12-23T01:17")
    final = archive.read("days", day)
    assert (final["state"], final["am"][0], final["moved"]) == ("final", honest(0, at("2026-12-20T00:00")), [])


def test_a_day_is_settled_in_time_even_when_the_first_stations_file_has_stopped(archive, monkeypatch):
    world, whole = Made("2026-12-21T01:17"), airports.station_rows
    job(archive, world)
    monkeypatch.setattr(airports, "station_rows", lambda host, place, year: None if place is PLACES[0] else whole(host, place, year))
    world.station_until = at("2026-12-28T19:30")
    job(archive, world, "2026-12-27T01:17")
    assert archive.read("days", date(2026, 12, 20))["state"] == "early"
    job(archive, world, "2026-12-29T01:17")
    settled = archive.read("days", date(2026, 12, 20))
    assert (settled["state"], settled["by"][0], settled["by"][1]) == ("final", "live", "station")


def test_it_crosses_into_a_new_year_before_the_new_station_files_exist(archive):
    (archive.root / "history" / "about.json").write_text(json.dumps({"last_run": "2026-12-30", "last_day": "2026-12-30"}))
    world = Made("2027-01-01T01:17")
    world.station_until = at("2026-12-31T23:30")
    job(archive, world)
    assert archive.read("days", date(2026, 12, 31))["state"] == "early"
    world.station_until = at("2027-01-02T19:30")
    job(archive, world, "2027-01-04T09:17")
    assert [archive.read("days", d)["state"] for d in archive.all("days")] == ["final", "final", "early", "early"]
    assert archive.read("days", date(2027, 1, 1))["am"][0] == thermometer(0, at("2027-01-01T00:00"))


def test_same_as_yesterday_knows_only_what_was_known(archive):
    world = Made("2026-12-21T01:17")
    for day in range(21, 27):
        job(archive, world, f"2026-12-{day}T01:17")
    job(archive, world, "2026-12-26T13:47")
    run = archive.read("runs", date(2026, 12, 26))
    assert run["am"]["same"][0] == [thermometer(0, at("2026-12-26T00:00"))] * 5     # this morning's is known
    assert run["pm"]["same"][0] == [thermometer(0, at("2026-12-25T12:00"))] * 5     # this evening's is not
    assert run["rain"]["same"][0] == [int(any(raining(0, at(f"2026-12-25T{h:02}:00")) for h in range(24)))] * 5
    late = archive.read("runs", date(2026, 12, 21))
    assert late is None or late["pm"]["same"][0] == [thermometer(0, at("2026-12-20T12:00"))] * 5


def test_an_unknown_unit_and_an_impossible_temperature_fail_the_run_and_become_holes(archive, monkeypatch):
    good = grib.decode

    def odd(message, param, step, day, hour=0):
        if param == "tp" and step == "48":
            raise grib.UnknownUnit("tp came in 'furlongs'")
        got = good(message, param, step, day, hour)
        return grib.Field([91.0, *got.values[1:]], got.version, got.units) if (param, step) == ("2t", "24") else got
    monkeypatch.setattr(grib, "decode", odd)
    world = Made("2026-12-21T13:47")
    log = job(archive, world)
    run = archive.read("runs", FIRST)
    assert len(log.faults) == 4 and any("furlongs" in f for f in log.faults) and any("91.0 °C at Delhi" in f for f in log.faults)
    assert run["am"]["ai"][0][0] is None and run["am"]["ai"][1][0] is not None
    assert run["rain"]["ai_mm"][0] == [None, None, 2.0, 2.0, 2.0]


def test_an_impossible_thermometer_fails_the_run_and_is_not_a_grade(archive, monkeypatch):
    honest = thermometer
    monkeypatch.setitem(globals(), "thermometer", lambda n, moment: 210.0 if n == 0 else honest(n, moment))
    log = job(archive, Made("2026-12-21T09:17"))
    day = archive.read("days", date(2026, 12, 20))
    assert len(log.faults) == 3 and "delhi reported 210.0 °C on 2026-12-20" in log.faults[0]
    assert archive.read("runs", FIRST)["am"]["same"][0] == [None] * 5
    assert (day["am"][0], day["pm"][0], day["am"][1]) == (None, None, honest(1, at("2026-12-20T00:00")))


def test_each_file_is_committed_and_sent_as_it_is_saved(archive, tmp_path):
    git = lambda *words, at=archive.root: subprocess.run(["git", "-C", str(at), *words], check=True, capture_output=True, text=True).stdout
    subprocess.run(["git", "init", "-q", "--bare", str(tmp_path / "far.git")], check=True)
    git("init", "-q", "-b", "forecast-archive")
    git("config", "user.name", "job"), git("config", "user.email", "job@example.invalid")
    git("remote", "add", "origin", str(tmp_path / "far.git"))
    git("add", "-A"), git("commit", "-qm", "The history"), git("push", "-q", "origin", "HEAD")
    pushing = Archive(archive.root, push=True)
    job(pushing, Made("2026-12-21T09:17"))
    job(pushing, Made("2026-12-21T13:47"))
    said = git("log", "--format=%s", "forecast-archive", at=tmp_path / "far.git").splitlines()
    assert said == ["2026-12-20, early grade", "The other weather models for the run of 2026-12-21", "Run of 2026-12-21", "The history"]


def test_the_pages_files_go_to_a_branch_of_one_commit_once_a_week(archive, tmp_path):
    git = lambda *words, at=archive.root: subprocess.run(["git", "-C", str(at), *words], check=True, capture_output=True, text=True).stdout
    far, site, log = tmp_path / "far.git", tmp_path / "site", daily.Log()
    subprocess.run(["git", "init", "-q", "--bare", str(far)], check=True)
    git("init", "-q", "-b", "forecast-archive")
    git("config", "user.name", "job"), git("config", "user.email", "job@example.invalid")
    git("remote", "add", "origin", str(far))
    git("add", "-A"), git("commit", "-qm", "The history"), git("push", "-q", "origin", "HEAD")
    before, asked = git("rev-parse", "forecast-archive", at=far), []

    def keep(clock: str, text: str, whole=True) -> list[str]:
        """What is on the branch after a look at that time."""
        def make(day, folder):
            asked.append(day)
            (folder / "map").mkdir(parents=True, exist_ok=True)
            (folder / "map" / "ai.bin").write_text(text)
            return whole
        daily.keep_snapshot(archive, site, "forecast-site", at(clock), log, make)
        there = git("branch", "--list", "forecast-site", at=far)
        return git("show", "forecast-site:map/ai.bin", at=far).split() + git("rev-list", "--count", "forecast-site", at=far).split() if there else []

    assert keep("2026-12-28T01:50", "none") == [] and asked == []        # the first job comes before the first run
    archive.save_run(date(2026, 12, 28), {"v": 1})
    assert keep("2026-12-28T05:00", "early", whole=False) == []          # the run was not all out, so it waits
    assert keep("2026-12-28T09:50", "first") == ["first", "1"]
    assert keep("2027-01-02T09:50", "second") == ["first", "1"] and len(asked) == 2
    log.say("faults", "Something broke")
    assert keep("2027-01-04T01:20", "broken") == ["first", "1"] and len(asked) == 2
    log.faults.clear()
    assert keep("2027-01-04T09:20", "third") == ["third", "1"] and asked[-1] == date(2026, 12, 28)
    assert git("rev-parse", "forecast-archive", at=far) == before and (archive.root / "runs").exists() and not (archive.root / "map").exists()
    assert git("status", "--porcelain").split() == ["??", "runs/"]


def test_the_crowd_is_kept_with_the_day_and_asked_for_again_when_the_site_was_shut(archive):
    world, day = Made("2026-12-21T09:17"), date(2026, 12, 20)
    world.bets[day] = Refused("The site did not answer")
    log = job(archive, world)
    assert log.faults == [] and "The site did not answer" in log.notes
    assert (archive.read("days", day)["state"], archive.read("days", day)["crowd"]) == ("early", None)
    first = {"n": [6] + [0] * 29, "temp": [21.5] + [None] * 29, "rain": [0.2] + [None] * 29}
    world.bets, world.station_until = {day: first}, at("2026-12-22T06:00")
    job(archive, world, "2026-12-25T01:17")
    assert (archive.read("days", day)["state"], archive.read("days", day)["crowd"]) == ("final", first)
    # A day whose crowd is known is not asked about again, and one that had nobody has none.
    assert archive.read("days", date(2026, 12, 21))["crowd"] is None


@pytest.mark.parametrize("change, fine", [
    ({}, True), ({"n": [1.5] * 30}, False), ({"n": [None] * 30}, False), ({"n": [-1] * 30}, False), ({"temp": [400.0] * 30}, False), ({"temp": ["warm"] * 30}, False),
    ({"temp": [True] * 30}, False), ({"rain": [2.0] * 30}, False), ({"rain": [0.5] * 29}, False), ({"rain": 5}, False), ({"day": "2026-12-19"}, False)])
def test_only_a_crowd_gets_into_the_archive(change, fine):
    answer = {"v": 1, "day": "2026-12-20", "n": [5] * 30, "temp": [21.4] * 30, "rain": [None] * 30, "note": "more"} | change
    read = lambda: sources.read_crowd(json.dumps(answer).encode(), date(2026, 12, 20))
    if fine:
        assert read() == {k: answer[k] for k in ("n", "temp", "rain")}
    else:
        with pytest.raises(Refused):
            read()
    with pytest.raises(Refused):
        sources.read_crowd(b"<html>", date(2026, 12, 20))


@pytest.mark.parametrize("account, address, site", [
    ("", "", None), ("studio", "", "https://plaiground.studio.workers.dev"), ("studio", "https://example.com/", "https://example.com"),
    ("", "https://example.com", "https://example.com"), ("", "http://example.com", None)])
def test_the_site_is_found_by_its_own_settings(account, address, site):
    # The real file with these two lines changed, so that a change to how it is written shows up here.
    settings = sources.SETTINGS.read_text()
    for name, value in (("workers_dev", account), ("address", address)):
        settings, found = re.subn(rf"^{name}:.*$", f'{name}: "{value}"', settings, flags=re.M)
        assert found == 1
    assert sources.site_address(settings) == site


def test_without_an_address_the_site_is_not_asked(tmp_path, monkeypatch):
    monkeypatch.setattr(sources, "SETTINGS", tmp_path / "site.yaml")
    sources.SETTINGS.write_text('workers_dev: ""\naddress: ""\n')
    assert sources.crowd(date(2026, 12, 20)) is None


# --- The other weather models -------------------------------------------------------------------------------------------
def test_the_other_weather_models_get_a_file_of_their_own_some_hours_later(archive):
    world = Made("2026-12-21T09:17")
    world.rivals_out["aurora"] = 11
    job(archive, world)
    before = archive.path("runs", FIRST).read_bytes()
    assert not archive.has("rivals", FIRST)
    assert job(archive, world, "2026-12-21T13:47").faults == []
    got = archive.read("rivals", FIRST)
    assert got["saved_at"] == "2026-12-21T13:47:00Z" and got["late"] is False and got["models"] is None
    assert got["am"]["gfs"][3] == [16.03, 17.03, 18.03, 19.03, 20.03] and got["pm"]["fourcastnet"][0] == [20.5, 21.5, 22.5, 23.5, 24.5]
    assert archive.path("runs", FIRST).read_bytes() == before
    again = picture(archive)
    job(archive, world, "2026-12-21T19:00")
    assert picture(archive) == again


def test_a_weather_model_that_does_not_come_is_waited_for_and_then_left_out(archive):
    world = Made("2026-12-21T10:30")
    world.rivals_out["graphcast"], world.rivals_wrong["pangu"] = 99, rivals.Broken("pangu's file lacks a step")
    job(archive, world)
    assert not archive.has("rivals", FIRST)
    log = job(archive, world, "2026-12-21T13:47")
    got = archive.read("rivals", FIRST)
    assert got["am"]["graphcast"] == got["am"]["pangu"] == [[None] * 5] * 30 and got["am"]["aurora"][0][0] is not None
    assert log.faults == [] and "Saved the other weather models for the run of 2026-12-21, without graphcast, pangu" in log.done


def test_a_file_that_is_laid_out_in_another_way_is_a_fault_and_the_others_are_saved(archive):
    world = Made("2026-12-21T13:47")
    world.rivals_wrong["aurora"] = rivals.Unlike("aurora's file is not laid out as it always was")
    log = job(archive, world)
    assert len(log.faults) == 1 and archive.read("rivals", FIRST)["am"]["aurora"][0] == [None] * 5 and archive.has("runs", FIRST)


def test_a_run_is_live_only_when_both_of_its_files_were_in_time(archive):
    """Our corrections have to be in the first file too, so here one says that they are."""
    world = Made("2026-12-21T09:17")
    world.rivals_out = dict.fromkeys(rivals.RIVALS, 20)
    job(archive, world)
    path = archive.path("runs", FIRST)
    path.write_text(path.read_text().replace('"models": null', '"models": "2026-12-01"'))
    job(archive, world, "2026-12-22T01:17")
    path = archive.path("rivals", FIRST)
    late = path.read_text().replace('"models": null', '"models": "2026-12-01"')
    assert archive.read("rivals", FIRST)["late"] is True
    for text, live in ((late, False), (late.replace('"late": true', '"late": false'), True)):
        path.write_text(text)
        assert bool(table.read(archive, FIRST).live[-1]) is live
