# Graded forecast

A room where a visitor bets on tomorrow's weather in an Indian city against ECMWF's physics model, its AI model and a correction trained here, and every forecast is graded in public. Only the daily job exists so far. The page follows.

| File in `job` | Does |
| --- | --- |
| `daily.py` | The one command. Asks what the archive lacks over the last ten days, does it, and stops |
| `sources.py` | ECMWF's files on Google's storage first, then on Amazon's. Reads one field at a time by its bytes |
| `grib.py` | One message to thirty values, in °C, millimetres or a share, at the grid point nearest each city |
| `airports.py` | NOAA's station files and live airport reports, as temperatures and rain |
| `archive.py` | The files on the branch `forecast-archive`. A run is written once and never edited |
| `watch.py` | The age of each source, the runs missed, and forecasters whose week was strange |
| `backfill.py` | The history since 1 March 2024, once |

`places.json` holds the thirty cities. Every list in every file follows its order.

```sh
python3.12 -m venv .venv && . .venv/bin/activate
pip install -r job/requirements.txt
python -m pytest -q job/tests
python -m job.daily --archive ARCHIVE --site SITE            # ARCHIVE is a checkout of forecast-archive. Nothing is pushed
python -m job.backfill --to 2026-12-27 --cache CACHE --into ARCHIVE
```

The workflow `forecast-job` runs the job three times a day from main and pushes each file as it is saved. From any other branch it writes to `forecast-archive-test`. It fails, and GitHub sends an email, when there is no new run for 36 hours, a field comes in an unknown unit, a temperature is outside −30 to 55 °C, or a part of the job breaks. The forecasts are saved before anything else is tried, and a part that breaks does not stop the others.

**What is live.** A run counts as live when it was saved before 00:00 UTC of the day after it, which is 5:30 in the morning in India, the first hour that it is graded on. One saved later is marked `late` and counts as replayed. A run with a part missing is left alone until it is twelve hours old, and is then saved with `null` for what no host has.

**Two grades.** The morning after, a day is graded from live airport reports and marked `early`. When NOAA's station files cover the whole day it is graded again and marked `final`. NOAA cuts its files in the middle of a day, so a file covers a day only when it has a report from a later one. A reading that the station file lacks keeps its live value.

**Rain** is read from the text of each airport report: rain, drizzle, snow or hail now or in the past hour. NOAA's own weather columns also count the forecast that ends many reports, such as `TEMPO 3000 TSRA`, so they are not used.

Forecasts are based on data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF), [www.ecmwf.int](https://www.ecmwf.int), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They are reduced to thirty points and converted to °C and millimetres.
