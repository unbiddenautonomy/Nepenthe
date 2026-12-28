"""Reading a few numbers out of a large file, on a small one that is made here in the same way."""
import io
from datetime import date

import h5py
import numpy as np
import pytest

from job import grib, rivals
from job.places import PLACES

DAY = date(2026, 12, 27)


class Shelf:
    """A host with one file on it."""

    def __init__(self, data: bytes):
        self.data, self.reads = data, []

    def size(self, path):
        return len(self.data) or None

    def get(self, path, start=0, length=None):
        self.reads.append((start, length))
        return self.data[start:start + length]


def warmth(step: int) -> np.ndarray:
    """K at every point of the grid: different at each, and at each step."""
    lat, lon = np.mgrid[90:-90.1:-0.25, 0:360:0.25]
    return (290 + lat / 10 + lon / 100 + step / 100).astype("<f4")


@pytest.fixture(scope="module")
def file():
    out = io.BytesIO()
    with h5py.File(out, "w") as f:
        f["latitude"], f["longitude"], f["time"] = 90 - 0.25 * np.arange(721), 0.25 * np.arange(1440), 1798329600 + 21600 * np.arange(41)
        f["time"].attrs["units"] = np.bytes_("seconds since 1970-01-01")
        field = f.create_dataset("t2", (41, 721, 1440), "<f4", chunks=(1, 721, 1440), compression="gzip", compression_opts=1, shuffle=True)
        field.attrs["units"] = np.bytes_("K")
        for step in range(0, 133, 6):
            field[step // 6] = warmth(step)
    return out.getvalue()


def test_only_the_wanted_fields_are_read_and_they_are_right(file):
    host = Shelf(file)
    got = rivals.read_ai(host, "graphcast", DAY)
    want = [(warmth(step).ravel()[rivals.NEAREST].astype(float) - 273.15).tolist() for step in rivals.STEPS]
    assert np.allclose(got, want, atol=1e-4) and np.shape(got) == (10, len(PLACES))
    assert sum(length for _, length in host.reads) < 0.7 * len(file)


def test_the_nearest_point_is_near():
    lat, lon = 90 - rivals.NEAREST // 1440 * 0.25, rivals.NEAREST % 1440 * 0.25
    assert max(max(abs(a - p.lat), abs(b - p.lon)) for a, b, p in zip(lat, lon, PLACES)) <= 0.125 + 1e-9


def test_a_run_that_is_not_there_is_none_and_one_that_is_cut_short_is_broken(file):
    assert rivals.read_ai(Shelf(b""), "pangu", DAY) is None
    for much in (0.3, 0.7):
        with pytest.raises(rivals.Broken):
            rivals.read_ai(Shelf(file[:int(much * len(file))]), "pangu", DAY)


@pytest.mark.parametrize("change", [
    lambda f: f["t2"].attrs.modify("units", np.bytes_("degC")), lambda f: f["latitude"].write_direct(-f["latitude"][:]), lambda f: f["time"].write_direct(f["time"][:] + 21600)])
def test_a_file_in_another_unit_or_grid_or_of_another_day_is_not_read(file, change):
    other = io.BytesIO(file)
    with h5py.File(other, "r+") as f:
        change(f)
    with pytest.raises(rivals.Unlike):
        rivals.read_ai(Shelf(other.getvalue()), "aurora", DAY)


def test_americas_model_is_read_by_its_own_index(monkeypatch):
    asked = []

    class Host:
        def get(self, path, start=None, length=None):
            asked.append((path, start, length))
            return b"580:100:d=2026122700:TMP:surface:24 hour fcst:\n581:700:d=2026122700:TMP:2 m above ground:24 hour fcst:\n582:950:d=2026122700:SPFH:2 m above ground:24 hour fcst:\n" if path.endswith(".idx") else b"message"
    monkeypatch.setattr(grib, "decode", lambda message, param, step, day: grib.Field([20.0 + int(step)] * len(PLACES), 1, "K"))
    got = rivals.read_gfs(Host(), DAY)
    assert asked[:2] == [("gfs.20261227/00/atmos/gfs.t00z.pgrb2.0p25.f024.idx", None, None), ("gfs.20261227/00/atmos/gfs.t00z.pgrb2.0p25.f024", 700, 250)]
    assert [row[0] for row in got] == [20.0 + step for step in rivals.STEPS]
    assert rivals.by_slot(got)["pm"][4] == [56.0, 80.0, 104.0, 128.0, 152.0]


def test_an_impossible_temperature_is_not_read(monkeypatch):
    monkeypatch.setattr(rivals, "read_gfs", lambda host, day: [[20.0] * 29 + [61.0]] * 10)
    with pytest.raises(rivals.Unlike):
        rivals.read({"gfs": None}, "gfs", DAY)
