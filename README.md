# Forecast archive

Every forecast that Graded forecast has saved for thirty Indian cities, and what the airports then reported. A job adds to this branch three times a day. It never edits a saved run.

| Path | Holds |
| --- | --- |
| `runs/2026/2026-12-28.json` | One midnight-UTC run, saved once. `saved_at` is when, and the date of its commit is the proof |
| `rivals/2026/2026-12-28.json` | The same run by five more weather models, and what our larger models made of all seven. It comes some hours later and keeps the same rules |
| `days/2026/2026-12-28.json` | One graded day. Written the morning after as `early`, and once more as `final` |
| `models/2026-12-01/` | Our corrections as they were fitted for one month, on what was known before it began |
| `history/` | Everything before the job's first day, read in one go. See below |
| `CHANGES.md` | Corrections, by date |

Every list of thirty follows the order of `places.json`. `null` means that the value is missing. Nothing is ever filled in by a guess.

## A run

`late` is true when the run was saved after 00:00 UTC of the day after it, the first hour it is graded on. A late run counts as replayed and not as live. `sources` names the copy of ECMWF's files that was read, and ECMWF's own number for the model's version. `models` is the month of our corrections, and `null` in a run that was saved without them.

`am` is 00:00 UTC, 5:30 in the morning in India. `pm` is 12:00 UTC, 5:30 in the evening. Each city has five numbers, for one to five days after the run. `same` repeats the last reading known when the run came out, `physics` is ECMWF's physics model and `ai` its AI model, all in °C, at the grid point nearest the airport. `line`, `running` and `ours` are our corrections of the two: a straight-line fit for each city, the AI model plus its average miss over the last 30 known days, and boosted trees for all cities. The band from `ours` less `half_band` to `ours` plus `half_band` should hold four outcomes in five.

`recent_am` and `recent_pm` keep the average miss of each model over the last 7 and 30 known days, as `ours` was told of them. With them, the file and the month's `trees.txt` are enough to work `ours` out again.

Under `rain`, `physics_mm` and `ai_mm` are the millimetres of the UTC day, `ensemble` is the share of ECMWF's 50 runs with more than 1 mm, and `same` is 1 or 0 for the last day known. The others are chances from 0 to 1: `usual` is how often it rained there at this time of year, `ours` a logistic fit for each city, and `trees` boosted trees for all.

## The other weather models

`gfs` is the physics model of NOAA, America's weather service. `graphcast` (Google), `aurora` (Microsoft), `pangu` (Huawei) and `fourcastnet` (NVIDIA) are AI models that NOAA runs from ECMWF's picture of the present. All are in °C, at the grid point nearest the airport. A model whose file is missing or broken at the source is `null` that day.

`blend`, `grove`, `net` and `team` are our larger models, which hear all seven. `blend` is their plain average, each with its own average miss of the last 30 known days taken off. `grove` is boosted trees and `net` two small neural networks, both told engineered features of recent misses. `team` is the average of those two, and the band of `half_band` around it should hold four outcomes in five. `told_am` and `told_pm` are the features that rest on what the airports had reported. With them and the files under `models`, `grove` and `net` can be worked out again.

A day counts as live in the league when both of its files were saved in time.

## A day

`am` and `pm` are the airport's thermometer in °C, and `analysis_am` and `analysis_pm` ECMWF's own analysis for the same hours. `rain` is 1 when at least one airport report of the UTC day named rain, drizzle, snow or hail at the airport, and `null` where a city is not graded on rain or has reports in fewer than 22 hours. `hours` counts the hours with a report. `by` says whether a city was graded from `live` reports or from the `station` file. `moved` lists the readings that differed between the two grades by more than 1 °C, or on rain: city, reading, early, final. A reading that a station file lacks keeps its live value.

## The history

| File | Columns |
| --- | --- |
| `forecasts.parquet` | `run`, `id`, `model` (`ifs` physics, `aifs` AI, `an12` the noon analysis), `param` (`2t` in °C, `tp` in mm from the start of the run), `step` in hours, `v`. Step 0 of `ifs` is the midnight analysis |
| `rivals.parquet` | `run`, `id`, `model`, `step`, `v` in °C for the other five weather models |
| `rain-chance.parquet` | `run`, `id`, `lead` in days, `chance_over_1mm` in percent |
| `airports.parquet` | `id`, `day`, `am`, `pm`, `hours`, `wet`, the number of reports of rain. `wet` is empty for the three cities that count the weather office's reports |
| `corrections.parquet` | `run`, `id`, `lead`, `slot`, and `line`, `running`, `ours`, `half_band`, `blend`, `grove`, `net`, `team` as a day's two files have them. `team_half` is the `half_band` of `team`. Replayed from June 2025, each month with fits that had seen nothing of it, and for the first live runs, which were saved before the job had corrections |
| `rain-corrections.parquet` | `run`, `id`, `lead`, and the chances `usual`, `ours`, `trees`, replayed in the same way |
| `runs.parquet` | For each run and model: the copy it was read from, the folder, and the model's version |
| `about.json` | The first and last run, the last graded day, and what no copy had |

## Credit

Forecasts: © European Centre for Medium-Range Weather Forecasts (ECMWF). This work is based on data and products of ECMWF, [www.ecmwf.int](https://www.ecmwf.int), published under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The material was changed: it is reduced to thirty points and converted to °C, millimetres and shares. ECMWF accepts no liability for errors or omissions in the data, for their availability, or for loss or damage from their use.

The other weather models: NOAA's GFS, and the runs of GraphCast, Aurora, Pangu-Weather and FourCastNet that NOAA and CIRA keep in their [public archive](https://registry.opendata.aws/aiwp/), which has no restrictions on its use. Radford and others, Bulletin of the American Meteorological Society, 2025, [doi 10.1175/BAMS-D-24-0057.1](https://doi.org/10.1175/BAMS-D-24-0057.1).

Airport reports: NOAA's Global Historical Climatology Network hourly (GHCNh), CC0, and the Aviation Weather Center of the United States National Weather Service.
