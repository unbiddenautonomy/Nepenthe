"""One GRIB message to thirty numbers, in °C, millimetres or a share from 0 to 1."""
from dataclasses import dataclass

import eccodes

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
}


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


def decode(message: bytes, param: str, step: str, day: str, hour: int = 0) -> Field:
    """The value at each place. The message has to say that it is the field, the step and the run that were asked for."""
    if message[:4] != b"GRIB" or message[-4:] != b"7777":
        raise WrongMessage(f"What came for {param}, step {step}, in the run of {day}, is not a whole GRIB message")
    handle = eccodes.codes_new_from_message(message)
    try:
        get = lambda key, kind=None: eccodes.codes_get(handle, key, kind)
        span = f"0-{step}" if param == "tp" else step
        asked, got = (param, span, day, hour), (get("shortName"), get("stepRange", str), get("dataDate", str), get("dataTime") // 100)
        if asked != got:
            raise WrongMessage(f"Asked for {asked} and got {got}")
        units = get("units")
        if (param, units) not in UNITS:
            raise UnknownUnit(f"{param} came in {units!r}, in the run of {day}")
        ours = UNITS[param, units]
        gap = get("missingValue") if get("bitmapPresent") else None
        raw = eccodes.codes_get_elements(handle, "values", nearest(handle))
        return Field([None if v == gap else float(ours(v)) for v in raw], get("generatingProcessIdentifier"), units)
    finally:
        eccodes.codes_release(handle)
