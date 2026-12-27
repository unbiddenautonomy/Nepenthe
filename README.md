# Forecast archive, for trying the job

A copy that the job writes to from any branch but main. Its history is cut at 24 December 2026, so that the job has something to do. Nothing here counts.

Every forecast that Graded forecast has saved for thirty Indian cities, and what the airports then reported. A job adds to this branch three times a day. It never edits a saved run.

| Path | Holds |
| --- | --- |
| `runs/2026/2026-12-28.json` | One midnight-UTC run, saved once. `saved_at` is when, and the date of its commit is the proof |
| `days/2026/2026-12-28.json` | One graded day. Written the morning after as `early`, and once more as `final` |
| `history/` | Everything before the job's first day, read in one go. See below |
| `CHANGES.md` | Corrections, by date |

Every list of thirty follows the order of `places.json`. `null` means that the value is missing. Nothing is ever filled in by a guess.

## A run

`late` is true when the run was saved after 00:00 UTC of the day after it, the first hour it is graded on. A late run counts as replayed and not as live. `sources` names the copy of ECMWF's files that was read, and ECMWF's own number for the model's version. `models` is the date of our corrections, and `null` while there are none.

`am` is 00:00 UTC, 5:30 in the morning in India. `pm` is 12:00 UTC, 5:30 in the evening. Each city has five numbers, for one to five days after the run. `same` repeats the last reading known when the run came out, `physics` is ECMWF's physics model and `ai` its AI model, all in °C, at the grid point nearest the airport.

Under `rain`, `physics_mm` and `ai_mm` are the millimetres of the UTC day, `ensemble` is the share of ECMWF's 50 runs with more than 1 mm, and `same` is 1 or 0 for the last day known.

## A day

`am` and `pm` are the airport's thermometer in °C, and `analysis_am` and `analysis_pm` ECMWF's own analysis for the same hours. `rain` is 1 when at least one airport report of the UTC day named rain, drizzle, snow or hail at the airport, and `null` where a city is not graded on rain or has reports in fewer than 22 hours. `hours` counts the hours with a report. `by` says whether a city was graded from `live` reports or from the `station` file. `moved` lists the readings that differed between the two grades by more than 1 °C, or on rain: city, reading, early, final.

## The history

| File | Columns |
| --- | --- |
| `forecasts.parquet` | `run`, `id`, `model` (`ifs` physics, `aifs` AI, `an12` the noon analysis), `param` (`2t` in °C, `tp` in mm from the start of the run), `step` in hours, `v`. Step 0 of `ifs` is the midnight analysis |
| `rain-chance.parquet` | `run`, `id`, `lead` in days, `chance_over_1mm` in percent |
| `airports.parquet` | `id`, `day`, `am`, `pm`, `hours`, `wet`, the number of reports of rain. `wet` is empty for the three cities that count the weather office's reports |
| `runs.parquet` | For each run and model: the copy it was read from, the folder, and the model's version |
| `about.json` | The first and last run, the last graded day, and what no copy had |

## Credit

Forecasts: © European Centre for Medium-Range Weather Forecasts (ECMWF). This work is based on data and products of ECMWF, [www.ecmwf.int](https://www.ecmwf.int), published under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The material was changed: it is reduced to thirty points and converted to °C, millimetres and shares. ECMWF accepts no liability for errors or omissions in the data, for their availability, or for loss or damage from their use.

Airport reports: NOAA's Global Historical Climatology Network hourly (GHCNh), CC0, and the Aviation Weather Center of the United States National Weather Service.
