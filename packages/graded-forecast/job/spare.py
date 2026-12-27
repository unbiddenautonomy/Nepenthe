"""A spare copy of the AI model's forecasts, for the days that Google lacks and Amazon will not hand over.

dynamical.org keeps ECMWF's AIFS Single since 1 April 2024 as one large array, under CC BY 4.0, rounded a little to save
room. On six days that Google holds too, it was within 0.13 °C and 0.2 mm of ECMWF's own files at the thirty cities, and
0.03 °C away on average. Only the backfill uses it, and it needs three more libraries: requirements-backfill.txt.
"""
from datetime import date

import numpy as np

from .places import PLACES
from .sources import WANTED

FIRST = date(2024, 4, 1)
STEP = 6    # hours between its fields


def nearest(latitudes: np.ndarray, longitudes: np.ndarray) -> tuple[list[int], list[int]]:
    """The row and column of the grid point nearest each place."""
    rows, columns = [], []
    for p in PLACES:
        lat, lon = np.radians(latitudes)[:, None], np.radians(longitudes)[None, :]
        here = np.sin((lat - np.radians(p.lat)) / 2) ** 2 + np.cos(lat) * np.cos(np.radians(p.lat)) * np.sin((lon - np.radians(p.lon)) / 2) ** 2
        row, column = np.unravel_index(np.argmin(here), here.shape)
        rows.append(int(row))
        columns.append(int(column))
    return rows, columns


def open_copy():
    import icechunk
    import xarray

    where = icechunk.s3_storage(bucket="dynamical-ecmwf-aifs-single", prefix="ecmwf-aifs-single-forecast/v0.1.0.icechunk/",
                                region="us-west-2", anonymous=True)
    return xarray.open_zarr(icechunk.Repository.open(where).readonly_session("main").store, chunks=None, consolidated=False)


def read(copy, day: date) -> dict[str, list[float]]:
    """The AI model's fields for one run, named and measured as `backfill.read_run` has them. Empty when a value is missing."""
    rows, columns = nearest(copy.latitude.values, copy.longitude.values)
    square = {"latitude": slice(min(rows), max(rows) + 1), "longitude": slice(min(columns), max(columns) + 1)}
    steps = 1 + max(int(step) for _, step in WANTED["ai"]) // STEP
    run = copy.sel(init_time=np.datetime64(f"{day}T00:00")).isel(lead_time=slice(0, steps), **square)
    at = (slice(None), [r - min(rows) for r in rows], [c - min(columns) for c in columns])
    warmth, rate = run.temperature_2m.values[at], run.precipitation_surface.values[at]     # °C, and mm a second since the last field
    total = np.cumsum(rate[1:] * STEP * 3600, axis=0)
    if np.isnan(warmth).any() or np.isnan(total).any():
        return {}
    return {f"{param}:{step}": [float(v) for v in (warmth[int(step) // STEP] if param == "2t" else total[int(step) // STEP - 1])]
            for param, step in WANTED["ai"]}
