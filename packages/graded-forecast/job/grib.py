"""One GRIB message to thirty numbers, in °C, millimetres, metres a second, hectopascals or a share from 0 to 1."""
from contextlib import contextmanager
from dataclasses import dataclass

import eccodes
import numpy as np

from .places import PLACES


class UnknownUnit(ValueError):
    """A field came in a unit this job has never seen. It stops the job, because a guess would look like a forecast."""


class WrongMessage(ValueError):
    """The bytes are not the field that was asked for."""


# What each field may come in, and how it becomes ours. The AI model gave rain in metres until February 2025, and in
# millimetres, written as kilograms on a square metre, after.
UNITS = {
    ("2t", "K"): lambda v: v - 273.15,
    ("tp", "m"): lambda v: v * 1000,
    ("tp", "kg m**-2"): lambda v: v,
    ("tpg1", "%"): lambda v: v / 100,
    # Only looked at, and never graded.
    ("2d", "K"): lambda v: v - 273.15,
    ("10u", "m s**-1"): lambda v: v,
    ("10v", "m s**-1"): lambda v: v,
    ("10fg", "m s**-1"): lambda v: v,
    ("10fg3", "m s**-1"): lambda v: v,
    ("tcc", "(0 - 1)"): lambda v: v,
    ("tcc", "%"): lambda v: v / 100,
    ("msl", "Pa"): lambda v: v / 100,
    ("tpg10", "%"): lambda v: v / 100,
    ("10fgg15", "%"): lambda v: v / 100,
}
GUSTS = {"10fg", "10fg3"}   # the strongest of the last hour until step 90, of the last three until 144, then of the last six


@dataclass(frozen=True)
class Field:
    values: list[float | None]   # one for each place
    version: int                 # ECMWF's number for the model version
    units: str                   # as the file had them


_nearest: dict[str, list[int]] = {}


def nearest(handle) -> list[int]:
    """Where in this file's own grid each place's nearest point is. Files differ in where longitudes start, and the first
    AI files use another grid, so it is asked of the library for every grid it meets and never worked out by hand."""
    grid = eccodes.codes_get(handle, "md5GridSection")
    if grid not in _nearest:
        # With npoints=1 the library gives the nearest. With npoints=4 it gives the corners of the square, in no order.
        _nearest[grid] = [eccodes.codes_grib_find_nearest(handle, p.lat, p.lon)[0].index for p in PLACES]
    return _nearest[grid]


@contextmanager
def opened(message: bytes, param: str, step: str, day: str, hour: int = 0):
    """A message as the library holds it. It has to say that it is the field, the step and the run that were asked for."""
    if message[:4] != b"GRIB" or message[-4:] != b"7777":
        raise WrongMessage(f"What came for {param}, step {step}, in the run of {day}, is not a whole GRIB message")
    handle = eccodes.codes_new_from_message(message)
    try:
        get = lambda key, kind=None: eccodes.codes_get(handle, key, kind)
        span = f"0-{step}" if param == "tp" else step
        said = get("stepRange", str).split("-")[-1] if param in GUSTS else get("stepRange", str)
        asked, got = (param, span, day, hour), (get("shortName"), said, get("dataDate", str), get("dataTime") // 100)
        if asked != got:
            raise WrongMessage(f"Asked for {asked} and got {got}")
        if (param, get("units")) not in UNITS:
            raise UnknownUnit(f"{param} came in {get('units')!r}, in the run of {day}")
        yield handle
    finally:
        eccodes.codes_release(handle)


def decode(message: bytes, param: str, step: str, day: str, hour: int = 0) -> Field:
    """The value at each place."""
    with opened(message, param, step, day, hour) as handle:
        units = eccodes.codes_get(handle, "units")
        gap = eccodes.codes_get(handle, "missingValue") if eccodes.codes_get(handle, "bitmapPresent") else None
        raw = eccodes.codes_get_elements(handle, "values", nearest(handle))
        return Field([None if v == gap else float(UNITS[param, units](v)) for v in raw], eccodes.codes_get(handle, "generatingProcessIdentifier"), units)


_points: dict[tuple, np.ndarray] = {}


def points(handle, north: float, west: float, step: float, rows: int, columns: int) -> np.ndarray:
    """Where in this file's own grid each point of a map is. The library says where every point of the grid lies, and the map's
    points have to be among them."""
    key = (eccodes.codes_get(handle, "md5GridSection"), north, west, step, rows, columns)
    if key not in _points:
        name = lambda lat, lon: np.round(lat * 100).astype(int) * 36_000 + np.round(lon * 100).astype(int) % 36_000
        there = name(eccodes.codes_get_array(handle, "latitudes"), eccodes.codes_get_array(handle, "longitudes"))
        lat, lon = np.meshgrid(north - step * np.arange(rows), west + step * np.arange(columns), indexing="ij")
        order = np.argsort(there)
        at = order[np.minimum(np.searchsorted(there[order], name(lat, lon)), len(order) - 1)]
        if (there[at] != name(lat, lon)).any():
            raise WrongMessage("The map's points are not in this file's grid")
        _points[key] = at
    return _points[key]


def everywhere(handle) -> np.ndarray:
    """The value at every point of the grid, with nan where there is none."""
    get = lambda key: eccodes.codes_get(handle, key)
    values = eccodes.codes_get_values(handle)
    ours = UNITS[get("shortName"), get("units")](values)
    return np.where(values == get("missingValue"), np.nan, ours) if get("bitmapPresent") else ours
