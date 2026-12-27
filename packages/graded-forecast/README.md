# Graded forecast

A room where a visitor bets on tomorrow's weather in an Indian city against ECMWF's physics model, its AI model and a correction trained here, and every forecast is graded in public. Only the daily job exists so far. The page follows.

| File in `job` | Does |
| --- | --- |
| `daily.py` | The one command. Asks what the archive lacks over the last ten days, does it, and stops |
| `sources.py` | ECMWF's files on Google's storage first, then on Amazon's. Reads one field at a time by its bytes |
| `grib.py` | One message to thirty values at the grid point nearest each city, or to the points of a map |
| `airports.py` | NOAA's station files and live airport reports, as temperatures and rain |
| `archive.py` | The files on the branch `forecast-archive`. A run is written once and never edited |
| `table.py` | The whole archive as arrays: what was forecast, and what then happened |
| `correct.py` | Our corrections of temperature and rain, and the band around them |
| `monthly.py` | Fits the corrections once a month, and replayed them once over the history |
| `grade.py` | The league: averages, intervals, ranks, each city's own test, and how honest the chances of rain are |
| `pack.py` | The small files that the page reads, with this month's trees and what went into them |
| `wide.py` | The whole forecast for the map and the cities, every field fifteen days ahead. Only looked at, and not kept in the archive |
| `watch.py` | The age of each source, the runs missed, and forecasters whose week was strange |
| `backfill.py` | The history since 1 March 2024, once |

`core` is the page's side of the same sums, in plain TypeScript without a browser. It reads the packed files, scores any row of the Board again, refits the 30-day fix with any memory, runs the month's trees, and works out SHAP values, which say how far each input moved a forecast. A test packs a small world and holds the two languages to the same numbers, and the SHAP values to LightGBM's own.

**How the files reach the page.** Once a week the job puts them on the branch `forecast-site`, as one commit that replaces the last, and `npm run data` copies them into the site. The site's Worker also answers at `/api/forecast/file/` from a store that the job will fill after every run. The page asks the store first. While it is empty or missing, everything comes from the copy.

`places.json` holds the thirty cities. Every list in every file follows its order.

```sh
python3.12 -m venv .venv && . .venv/bin/activate
pip install -r job/requirements.txt
python -m pytest -q job/tests
python -m job.daily --archive ARCHIVE --site SITE            # ARCHIVE is a checkout of forecast-archive. Nothing is pushed
python -m job.monthly --archive ARCHIVE                      # this month's fits, if they are not there yet
python -m job.wide --day 2026-12-27 --site SITE              # the whole forecast. It reads about 810 MB
python -m job.backfill --to 2026-12-27 --cache CACHE --into ARCHIVE
```

The workflow `forecast-job` runs the job three times a day from main and pushes each file as it is saved. From any other branch it writes to `forecast-archive-test`. It fails, and GitHub sends an email, when there is no new run for 36 hours, a field comes in an unknown unit, a temperature is outside −30 to 55 °C, or a part of the job breaks. The forecasts are saved before anything else is tried, and a part that breaks does not stop the others.

**What is live.** A run counts as live when it was saved before 00:00 UTC of the day after it, which is 5:30 in the morning in India, the first hour that it is graded on. One saved later is marked `late` and counts as replayed. A run with a part missing is left alone until it is twelve hours old, and is then saved with `null` for what no host has.

**Two grades.** The morning after, a day is graded from live airport reports and marked `early`. When NOAA's station files cover the whole day it is graded again and marked `final`. NOAA cuts its files in the middle of a day, so a file covers a day only when it has a report from a later one. A reading that the station file lacks keeps its live value.

**Rain** is read from the text of each airport report: rain, drizzle, snow or hail now or in the past hour. NOAA's own weather columns also count the forecast that ends many reports, such as `TEMPO 3000 TSRA`, so they are not used.

**Our corrections** learn from the two models' own misses. `running` is the AI model plus its average miss over the last 30 known days. `line` is a straight-line fit on both models for each city, hour and lead. `ours` is one set of boosted trees for all cities, on both models, their recent misses and the season. `half_band` is half the width of a band around `ours` that should hold four outcomes in five. For rain, `usual` is how often it rains there at that time of year, `ours` a logistic fit for each city, and `trees` one set of trees for all. They are fitted again in the first run of each month, on what was known before the month began, and saved under `models`. A test shuffles every later outcome and expects the same answers. If the corrections break, the run is saved without them.

**A gap is called real** when its 95% interval is clear of zero. Which model does better drifts slowly, so neighbouring days are no separate proof: days are drawn again in blocks of twenty, and each city's Diebold-Mariano test counts twenty days of likeness, where the paper would count at most four. Among the thirty cities, at most one call in ten is expected to be false.

Forecasts are based on data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF), [www.ecmwf.int](https://www.ecmwf.int), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They are reduced to thirty points and converted to °C and millimetres.
