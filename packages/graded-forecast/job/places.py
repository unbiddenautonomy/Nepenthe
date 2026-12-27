"""The thirty cities, always in the order of places.json. Every list in every file follows it."""
import json
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Place:
    id: str
    name: str
    ghcn: str      # the station's number in NOAA's hourly files
    icao: str      # the airport's code, empty where it has none
    lat: float
    lon: float
    elev: float    # metres
    rain: bool     # graded on rain as well
    live: bool     # the live airport service carries it
    reports: str   # the one kind of report that counts here: airport or office


PLACES = [Place(**p) for p in json.loads((Path(__file__).parent.parent / "places.json").read_text())]
