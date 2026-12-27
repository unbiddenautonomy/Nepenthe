"""What the airports reported: NOAA's hourly station files for the final grade, live reports for the early one.

Both become the same plain list of reports, and one rule turns a list into a day's outcome. A city counts one kind of
report only, because the weather office's thermometer and the airport's differ by up to 1.4 °C under the same station.
"""
import io
import math
import re
import time
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

import pyarrow
import pyarrow.parquet as parquet
import requests

from .places import Place
from .sources import AGENT, Host, Refused

HALF_HOUR = timedelta(minutes=30)
HOURS_FOR_RAIN = 22    # a day with reports in fewer hours could have hidden a shower, and is not graded on rain


@dataclass(frozen=True)
class Report:
    at: datetime            # UTC
    temp: float | None      # °C
    rain: bool              # rain, drizzle, snow or hail at the station, now or in the past hour


@dataclass(frozen=True)
class Outcome:
    am: float | None        # °C at 00:00 UTC, 5:30 in the morning in India
    pm: float | None        # °C at 12:00 UTC, 5:30 in the evening
    hours: int              # hours of the UTC day with a report
    wet: int                # reports of rain in that day

    def rained(self, place: Place) -> int | None:
        """1 or 0, or None where the city or the day is not graded on rain."""
        return int(self.wet > 0) if place.rain and self.hours >= HOURS_FOR_RAIN else None


# --- Rain or not -------------------------------------------------------------------------------------------------------
# An airport report runs: code, time, wind, visibility, weather now, clouds, temperature/dew point, pressure, weather in the
# past hour marked RE, and then a forecast for the next two hours: "TEMPO 3000 TSRA". NOAA's files and other readers take
# rain in that forecast for rain at the airport, so the report's own text is read here and the forecast left out.
REPORT = re.compile(r"\b([A-Z]{4}) \d{6}Z\b(.*)", re.S)
AFTER_WEATHER = re.compile(r"\s(?:M?\d\d|//)/(?:M?\d\d|//)?(?=\s|$)|\sQ\s?\d{4}|\sT\s?EMPO|\sBECMG|\sNOSIG")
RAIN = {"RA", "DZ", "SN", "SG", "GR", "GS", "PL"}    # rain, drizzle, snow, snow grains, hail, small hail, ice pellets
WEATHER = RAIN | {"MI", "PR", "BC", "SH", "TS", "FZ", "IC", "UP", "BR", "FG", "FU", "VA", "DU", "SA", "HZ", "PO", "SQ", "FC", "SS", "DS"}


def rain_group(group: str) -> bool:
    """Whether one group of a report, such as "-TSRA", says that rain, drizzle, snow or hail fell at the airport itself.
    VC is nearby and not here, and BL and DR are snow lifted by the wind, so none of the three is in the table above."""
    letters = group.lstrip("+-").removeprefix("RE")
    pairs = {letters[i:i + 2] for i in range(0, len(letters), 2)}
    return bool(pairs & RAIN) and pairs <= WEATHER


def rain_report(text: str | None) -> bool | None:
    """Whether an airport report says that it rained now or in the past hour. None when the text is not an airport report."""
    found = REPORT.search(text or "")
    if not found:
        return None
    body = found[2].replace("=", " ")
    now, *later = AFTER_WEATHER.split(body, maxsplit=1)
    return any(rain_group(g) for g in now.split()) or any(rain_group(g) for g in " ".join(later).split() if g.startswith("RE"))


# --- NOAA's station files ----------------------------------------------------------------------------------------------
STATION_FILES = "https://noaa-ghcnh-pds.s3.amazonaws.com/hourly/access/by-year/"
KINDS = {"airport": ("FM15", "FM16"), "office": ("FM12", "FM94")}
BAD_QUALITY = {"3", "7"}    # NOAA marks a wrong value with these


def noaa() -> Host:
    return Host("noaa", STATION_FILES, at_once=4, tries=6, first_wait=1, longest_wait=16, patience=120)


def station_rows(host: Host, place: Place, year: int) -> list[dict] | None:
    """A station's rows for a year. None when there is no such file, as in the first days of a year."""
    content = host.get(f"{year}/parquet/GHCNh_{place.ghcn}_{year}.parquet")
    if content is None:
        return None
    if content[:4] != b"PAR1" or content[-4:] != b"PAR1":
        raise Refused(f"The station file of {place.id} for {year} is not a whole parquet file")
    wanted = ["DATE", "temperature", "temperature_Quality_Code", "temperature_Report_Type", "REM"]
    try:
        table = parquet.ParquetFile(io.BytesIO(content))
        rows = table.read([c for c in wanted if c in table.schema_arrow.names]).to_pylist()
    except (pyarrow.ArrowException, OSError) as error:
        raise Refused(f"The station file of {place.id} for {year} cannot be read: {error}")
    if not rows:
        raise Refused(f"The station file of {place.id} for {year} has no rows")
    return rows


def moment(row: dict) -> datetime:
    return datetime.fromisoformat(row["DATE"]).replace(tzinfo=timezone.utc)


def from_station(rows: Iterable[dict], place: Place) -> list[Report]:
    """The reports of this city's own kind. A report of the other kind never becomes a reading."""
    out = []
    for row in rows:
        if not str(row.get("temperature_Report_Type") or "").startswith(KINDS[place.reports]):
            continue
        temp, quality = row.get("temperature"), str(row.get("temperature_Quality_Code") or "").strip()
        good = temp is not None and temp == temp and quality not in BAD_QUALITY
        out.append(Report(moment(row), float(temp) if good else None, bool(rain_report(row.get("REM")))))
    return out


# --- Live reports ------------------------------------------------------------------------------------------------------
LIVE = "https://aviationweather.gov/api/data/metar"
MOST = 400    # the service sends no more than this many reports a call, and does not say when it has cut some


def ask_live(codes: list[str], since: datetime, until: datetime | None = None, tries: int = 4) -> list[dict]:
    """The service's own rows for some airports, up to now or up to a moment. A full answer may have been cut, so it is
    asked again in halves: first half the airports, then half the time."""
    end = until or datetime.now(timezone.utc)
    params = {"ids": ",".join(codes), "format": "json", "hours": math.ceil((end - since) / timedelta(hours=1))}
    if until:
        params["date"] = f"{until:%Y%m%d_%H%M}"
    why = ""
    for attempt in range(tries):
        time.sleep(1 if attempt == 0 else 5 * attempt)    # well inside its hundred calls a minute
        try:
            answer = requests.get(LIVE, params=params, headers={"User-Agent": AGENT}, timeout=(10, 30))
            rows = answer.json() if answer.status_code == 200 else None
        except requests.RequestException as error:    # an answer that is not JSON is one of these too
            why = type(error).__name__
            continue
        if answer.status_code == 204:
            return []
        if rows is not None:
            if len(rows) < MOST:
                return rows
            if len(codes) > 1:
                half = len(codes) // 2
                return ask_live(codes[:half], since, until, tries) + ask_live(codes[half:], since, until, tries)
            middle = since + (end - since) / 2
            return ask_live(codes, since, middle, tries) + ask_live(codes, middle, until, tries)
        why = str(answer.status_code)
    raise Refused(f"The live airport service did not answer for {params['ids']}. The last answer was {why}")


def live(places: list[Place], since: datetime) -> dict[str, list[Report]]:
    """Every live city's reports since a moment. A city that sent none has an empty list."""
    asked = [p for p in places if p.live]
    # An airport sends two reports an hour, and now and then one more. As many airports a call as fit under the limit.
    expected = 2.2 * ((datetime.now(timezone.utc) - since) / timedelta(hours=1))
    together = max(1, int(MOST // expected))
    rows = [row for i in range(0, len(asked), together) for row in ask_live([p.icao for p in asked[i:i + together]], since)]
    return {p.id: from_live([row for row in rows if row["icaoId"] == p.icao]) for p in asked}


def from_live(rows: Iterable[dict]) -> list[Report]:
    """One airport's live rows. Where a report was corrected, the one received last counts."""
    latest = {row["obsTime"]: row for row in sorted(rows, key=lambda r: r.get("receiptTime") or "")}
    return [Report(datetime.fromtimestamp(at, timezone.utc), None if row.get("temp") is None else float(row["temp"]),
                   bool(rain_report(row.get("rawOb"))))
            for at, row in sorted(latest.items())]


# --- A day's outcome ---------------------------------------------------------------------------------------------------
def reading(temps: dict[datetime, float], at: datetime) -> float | None:
    """The report at the hour. Without one, the average of the reports half an hour before and after, if both exist."""
    if at in temps:
        return temps[at]
    before, after = temps.get(at - HALF_HOUR), temps.get(at + HALF_HOUR)
    return None if before is None or after is None else (before + after) / 2


def outcomes(reports: Iterable[Report], days: Iterable[date]) -> dict[date, Outcome]:
    temps: dict[datetime, float] = {}
    hours: dict[date, set[int]] = {}
    wet: dict[date, int] = {}
    for r in reports:
        if r.temp is not None:
            temps.setdefault(r.at, r.temp)
        hours.setdefault(r.at.date(), set()).add(r.at.hour)
        wet[r.at.date()] = wet.get(r.at.date(), 0) + r.rain
    out = {}
    for day in days:
        midnight = datetime(day.year, day.month, day.day, tzinfo=timezone.utc)
        out[day] = Outcome(reading(temps, midnight), reading(temps, midnight + timedelta(hours=12)), len(hours.get(day, ())), wet.get(day, 0))
    return out
