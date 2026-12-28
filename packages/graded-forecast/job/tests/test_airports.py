"""Airports: what counts as rain, which reports count, and how a reading is made."""
from datetime import date, datetime, timedelta, timezone

import pytest

from job import airports
from job.places import PLACES

PLACE = {p.id: p for p in PLACES}
DAY = date(2026, 12, 20)

# Judged by hand from the METAR code, before the functions were written.
GROUPS = {
    "RA": True, "-RA": True, "+RA": True, "DZ": True, "-DZ": True, "SHRA": True, "-SHRA": True, "TSRA": True, "+TSRA": True,
    "-TSRAGR": True, "TSGS": True, "GR": True, "SN": True, "-SN": True, "SG": True, "PL": True, "FZRA": True, "RASN": True,
    "-RABR": True, "-DZMIFG": True, "RERA": True, "RETSRA": True,
    "VCSH": False, "VCTS": False, "VCRA": False, "TS": False, "HZ": False, "BR": False, "FG": False, "MIFG": False, "BCFG": False,
    "FU": False, "DU": False, "DS": False, "SQ": False, "PO": False, "BLSN": False, "DRSN": False, "": False, "-": False,
    "SCT018": False, "RVR": False, "NSC": False, "28018KT": False, "CAVOK": False,
}
# Real reports. The last eight name rain only in the forecast that ends them, which NOAA's file takes for rain that fell.
REPORTS = {
    "MET068METAR VIJP 051630Z VRB02KT 2000 -RA BKN025 BKN080 25/24 Q1005 NOSIG=": True,
    "MET104METAR VABB 050900Z 24011KT 1600 RR27/1800 RA FEW012 SCT018 FEW030CB BKN090 28/25 Q1001 TEMPO 0800 +SHRA=": True,
    "MET092METAR VECC 010400Z 00000KT 0650 R01R/1000 -DZMIFG SCT018 BKN090 23/22 Q1014 BECMG 0800 MIFG=": True,
    "METAR VABB 210400Z 26008KT 3000 BR SCT018 27/25 Q1006 RERA NOSIG": True,
    "MET076METAR VIDP 070400Z 15004KT 2500 VCRA FEW015 BKN030 OVC090 29/27 Q1002 NOSIG=": False,
    "METAR VIAR 271900Z 31003KT 0000 R34/0375 R16/0225 FG VV/// 10/10 Q1021 NOSIG": False,
    "METAR VOMM 031630Z 06010KT 6000 SCT018 BKN100 28/25 Q1016 BECMG 5000 -DZ BR": False,
    "METAR VEGT 141630Z COR 31013KT 1700 BR SCT018 FEW025CB BKN100 17/16 Q1014 TEMPO 1500 -TSRA": False,
    "MET092METAR VABB 201700Z 24008KT 2200 BR FEW012 SCT018 FEW030CB OVC090 26/25 Q1005 TEMPO1500 SHRA=": False,
    "MET092METAR VECC 300100Z 20006KT 2800 HZ SCT018 FEW030 BKN100 29/28 Q1000 T EMPO FM0130 1500 TSRA=": False,
    "MET075METAR VECC 260030Z 01006KT 3200 HZ SCT018 BKN100 28/27 Q0992 TEMP 200 0 RA=": False,
    "MET096METAR VAAH 031300Z 19010G20KT 4000 HZ FEW015 SCT020 FEW030TCU BKN080 26/22 Q1008 TEMOI 3000 -RA=": False,
    "VOCL 212200Z 12001KT 5000 BR FEW012 FEW025CB 24/21 Q1010 3000 -RABR": False,
    "METAR VOCL 282200Z 11004KT 5000 TS BR SCT012 FEW025CB BKN080 26/24 Q1013 TEMPO 3000 TSRA": False,
}


@pytest.mark.parametrize("group, rain", GROUPS.items())
def test_weather_groups(group, rain):
    assert airports.rain_group(group) is rain


@pytest.mark.parametrize("text, rain", REPORTS.items())
def test_rain_that_fell_and_not_rain_that_was_forecast(text, rain):
    assert airports.rain_report(text) is rain


def test_a_weather_office_message_is_not_an_airport_report():
    assert airports.rain_report("SYN07642181 31596 60708 10312 20259 49934 70521 84520 333 10324 59031 84630 85459=") is None


WET = "METAR VIDP 201200Z 15004KT 2500 -RA FEW015 21/20 Q1002 NOSIG"


def row(hour: str, temp, kind="FM15", quality="1", **more):
    return {"DATE": f"2026-12-20T{hour}:00", "temperature": temp, "temperature_Report_Type": kind, "temperature_Quality_Code": quality, **more}


def test_a_report_of_the_wrong_kind_never_becomes_a_reading():
    rows = [row("00:00", 8.4, "FM12"), row("12:00", 21.3, "FM94_1"), row("03:00", 11.0, "FM12")]
    airport = airports.outcomes(airports.from_station(rows, PLACE["delhi"]), [DAY])[DAY]
    assert airport == airports.Outcome(None, None, 0, 0)
    office = airports.outcomes(airports.from_station(rows, PLACE["jodhpur"]), [DAY])[DAY]
    assert office == airports.Outcome(8.4, 21.3, 3, 0)
    assert airports.from_station([row("00:00", 9.0)], PLACE["jodhpur"]) == []


def test_a_skipped_hour_is_the_average_of_its_two_neighbours_or_nothing():
    both = [row("11:30", 22.0), row("12:30", 21.0)]
    assert airports.outcomes(airports.from_station(both, PLACE["delhi"]), [DAY])[DAY].pm == 21.5
    assert airports.outcomes(airports.from_station(both[:1], PLACE["delhi"]), [DAY])[DAY].pm is None


@pytest.mark.parametrize("quality", ["3", "7"])
def test_a_value_that_noaa_marks_as_wrong_is_dropped(quality):
    rows = [row("12:00", 45.0, quality=quality, REM=WET)]
    assert airports.outcomes(airports.from_station(rows, PLACE["delhi"]), [DAY])[DAY] == airports.Outcome(None, None, 1, 1)


def test_rain_is_graded_only_in_rain_cities_on_days_with_enough_reports():
    wet = airports.Outcome(20, 25, 24, 3)
    assert (wet.rained(PLACE["delhi"]), wet.rained(PLACE["bhopal"])) == (1, None)
    assert airports.Outcome(20, 25, 21, 3).rained(PLACE["delhi"]) is None
    assert airports.Outcome(20, 25, 22, 0).rained(PLACE["delhi"]) == 0


class Saved:
    """A host that gives one saved answer."""
    def __init__(self, content):
        self.content = content

    def get(self, path):
        return self.content


def test_an_error_page_under_a_station_files_name_is_refused():
    with pytest.raises(airports.Refused):
        airports.station_rows(Saved(b"<?xml version='1.0'?><Error><Code>NoSuchKey</Code></Error>"), PLACE["delhi"], 2026)
    assert airports.station_rows(Saved(None), PLACE["delhi"], 2027) is None


def test_reports_are_read_at_their_own_moment():
    assert airports.moment(row("23:30", 9)) == datetime(2026, 12, 20, 23, 30, tzinfo=timezone.utc)


def live_row(minute: int, temp, text=WET, received="2026-12-20T12:05:00Z"):
    at = datetime(2026, 12, 20, 12, minute, tzinfo=timezone.utc)
    return {"icaoId": "VIDP", "obsTime": int(at.timestamp()), "receiptTime": received, "temp": temp, "rawOb": text}


def test_a_live_report_and_its_station_row_say_the_same():
    from_file = airports.from_station([row("12:00", 21.0, REM=WET)], PLACE["delhi"])
    assert airports.from_live([live_row(0, 21)]) == from_file


def test_a_corrected_live_report_replaces_the_first():
    rows = [live_row(0, 23, received="2026-12-20T12:20:00Z"), live_row(0, 32)]
    assert [r.temp for r in airports.from_live(rows)] == [23.0]


class Service:
    """The live service with one report every half hour, which sends its first 400 and says nothing about the rest."""
    def __init__(self, monkeypatch):
        self.calls = 0
        monkeypatch.setattr(airports.time, "sleep", lambda s: None)
        monkeypatch.setattr(airports.requests, "get", self.get)

    def get(self, url, params, **more):
        self.calls += 1
        until = datetime.strptime(params["date"], "%Y%m%d_%H%M").replace(tzinfo=timezone.utc) if "date" in params else NOW
        steps = range(int(until.timestamp()) // 1800, int((until - timedelta(hours=params["hours"])).timestamp()) // 1800, -1)
        self.rows = [{"icaoId": code, "obsTime": 1800 * n, "temp": 20, "rawOb": WET} for code in params["ids"].split(",") for n in steps]
        return self

    status_code = 200

    def json(self):
        return self.rows[:400]


NOW = datetime(2026, 12, 21, 1, 17, tzinfo=timezone.utc)


def test_a_cut_answer_is_asked_again_in_parts_until_nothing_is_lost(monkeypatch):
    service = Service(monkeypatch)
    monkeypatch.setattr(airports, "datetime", type("Clock", (datetime,), {"now": staticmethod(lambda tz=None: NOW)}))
    for hours in (36, 240):
        got = airports.live(PLACES, NOW - timedelta(hours=hours))
        assert set(got) == {p.id for p in PLACES if p.live}
        assert all(len({r.at for r in reports}) >= 2 * hours for reports in got.values())
    assert service.calls < 150


def test_an_answer_that_is_not_json_is_a_refusal_and_not_a_crash(monkeypatch):
    page = airports.requests.Response()
    page.status_code, page._content = 200, b"<html>Try later</html>"
    monkeypatch.setattr(airports.time, "sleep", lambda s: None)
    monkeypatch.setattr(airports.requests, "get", lambda *a, **k: page)
    with pytest.raises(airports.Refused, match="JSONDecodeError"):
        airports.ask_live(["VIDP"], datetime.now(timezone.utc) - timedelta(hours=36))


def test_a_station_file_that_is_damaged_inside_is_refused():
    with pytest.raises(airports.Refused):
        airports.station_rows(Saved(b"PAR1" + b"x" * 400 + b"PAR1"), PLACE["delhi"], 2026)
