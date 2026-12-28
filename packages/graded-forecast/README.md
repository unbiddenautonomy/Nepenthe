# Graded forecast

A room where a visitor guesses tomorrow's weather in an Indian city against ECMWF's physics model, its AI model and the best model trained here, and every forecast is graded in public. A ranking sets fifteen forecasters side by side: seven weather models, seven models of ours and one simple rival. A visitor can also pick base and engineered features and train a model on them in the browser. The site opens the page from `rooms/graded-forecast.yaml`.

| File in `job` | Does |
| --- | --- |
| `daily.py` | The one command. Asks what the archive lacks over the last ten days, does it, and stops |
| `sources.py` | ECMWF's files on Google's storage first, then on Amazon's. Reads one field at a time by its bytes |
| `grib.py` | One message to thirty values at the grid point nearest each city, or to the points of a map |
| `airports.py` | NOAA's station files and live airport reports, as temperatures and rain |
| `archive.py` | The files on the branch `forecast-archive`. A run is written once and never edited |
| `table.py` | The whole archive as arrays: what was forecast, and what then happened |
| `rivals.py` | The other five weather models: NOAA's GFS, and GraphCast, Aurora, Pangu-Weather and FourCastNet as NOAA runs them |
| `correct.py` | Our first corrections, of temperature and rain, and the band around our best forecast |
| `clever.py` | The engineered features: lags, rolling and fading means, momentum, volatility, neighbours, days like this one, and more |
| `larger.py` | Our larger models. They hear all seven weather models and are told every feature |
| `workshop.py` | The one file that a visitor's browser trains on |
| `monthly.py` | Fits the corrections once a month, and replayed them once over the history |
| `grade.py` | The league: averages, intervals, ranks, each city's own test, which models say the same, and how honest the chances of rain are |
| `pack.py` | The small files that the page reads, with this month's trees and what went into them |
| `wide.py` | The whole forecast for the map and the cities, every field fifteen days ahead. Only looked at, and not kept in the archive |
| `store.py` | Puts the same files in the site's own store after each run, so that the page is minutes old and not a week |
| `watch.py` | The age of each source, the runs missed, and forecasters whose week was strange |
| `backfill.py` | The history of ECMWF's two models since 1 March 2024, once. `rivals.py` has a command of its own for the others |

`core` is the page's side of the same sums, in plain TypeScript without a browser. It reads the packed files, scores any row of the Board again, works out the 30-day correction for any number of days, runs the month's trees, and works out SHAP values, which say how far each input moved a forecast. For the workshop it makes the same engineered features as `clever.py`, and trains a straight line, boosted trees or a neural network on them. A test packs a small world and holds the two languages to the same numbers, features and all, and the SHAP values to LightGBM's own.

`room` is the page. It has five pages behind one row of tabs, and each brings its own code and files when it is opened.

| Page | What it answers |
| --- | --- |
| Forecast | How warm will it be, and why? A map of India, and one city: a guess, the next five days, the hours, and what moved the forecast |
| Compare models | Which model should you trust? A ranking, a map of who wins where, and four more pictures, each under a title that says what comes out of it |
| Build a model | What helps a model? Base features, engineered features and two traps, apart from each other, with the score always in view |
| Play | Can you beat the models? Ten old evenings, graded at once, and the visitor's own guesses for tomorrow |
| How it works | Four steps in short, and then the Card, the Board, the Trace and the Ledger |

All of them look at one scene: a city, a day, an hour, a judge and a model. A change on one page is a change on all. Until a visitor has guessed tomorrow at 5:30 PM in a city, no page shows or reads out what the forecasters say of it. A visitor who would rather look first can skip, which opens every city for that day, and a guess made after that says so. The first guess on a city and a day stands. Guesses are kept on the visitor's own device, and one made before its forecast was seen also joins the crowd. In the code and the files a guess is a `bet`. The coastline is Natural Earth's, and no country's border is drawn.

| File in `room` | Does |
| --- | --- |
| `main.ts` | The five pages, the map that two of them share, the time on it, and each file read once |
| `scene.ts` | What the whole room is looking at, and the lists with a name above them that change it |
| `make.ts`, `room.css` | Elements, rows of buttons and rows of tabs, and how they look |
| `map.ts` | The painted map, its moving wind and the cities on it |
| `city.ts` | The city that is open, in four parts: the guess, the next five days, hour by hour, and why |
| `charts.ts` | The city's six strips, one at a time |
| `thermometer.ts` | The slider to guess on, and everyone's marks once the guess is locked |
| `why.ts` | What moved a forecast, clue by clue, and what the model would have said if told something else |
| `compare.ts` | The page that sets the models side by side: six questions, one picture at a time |
| `league.ts` | The ranking: every forecaster's average miss, by either judge. Any row can be worked out again in the tab from the raw numbers |
| `marks.ts` | What the map shows when it compares models: who has been closest in each city, or how far apart all seven are |
| `differ.ts` | Three pictures of the models: their misses by days ahead, which of them say the same, and each one in every city |
| `swarm.ts` | What our trees listen to, over 500 past forecasts at once |
| `about.ts`, `names.ts` | What every model and every clue is called, in plain words, and what each model is |
| `workshop.ts`, `train.ts` | The workshop, and its training on a second thread, so that the page stays quick |
| `bench.ts` | One dial for how many days the 30-day correction learns from |
| `past.ts`, `scores.ts`, `mine.ts` | Ten old evenings, the bars of everyone's average miss, and the visitor's own record |
| `panels.ts` | How it works. `card.ts` says what our best model is and is not for. `board.ts` has every average, how honest the chances are, and the worst misses. `trace.ts` makes one forecast again, tree by tree, and holds it to the saved one. `ledger.ts` says what the live record has cost |
| `setting.ts` | Reads `public/setting.json` |
| `site.ts` | What the room and the site around it tell each other |
| `keep.ts` | What the visitor's device remembers |
| `crowd.ts` | Sends a guess to the crowd, and says how the crowd has done |

**How the files reach the page.** Once a week the job puts them on the branch `forecast-site`, as one commit that replaces the last, and `npm run data` copies them into the site. The site's Worker also answers at `/api/forecast/file/` from a store, Workers KV, that the job fills after every run on main. It writes `today.json` last, so nobody is sent to a file that is not there yet. The page asks the store first. While it is empty or missing, everything comes from the copy. While the branch is missing too, the page gets the sample that its tests use, and says so.

**What the owner can turn** is in `public/setting.json`, and needs no change to the code. `level` is `live`, or `recorded` to show the last copy and ask the store nothing. `bets` lets visitors' guesses reach the crowd. `open_on_truth` is the judge that the ranking opens on, `airport` or `analysis`. `hide_until_bet` keeps tomorrow closed until a guess is locked.

**The crowd** is a forecaster made of the visitors. A bet goes to the site's Worker (`worker/crowd.ts`) with a random number that the page made up, and nothing else. A day takes bets until it begins in India, one for each device and city, and the first one stands. Once it has closed, `/api/forecast/crowd?day=2026-12-28` gives how many bets each city had, and the middle one where there were at least five, so that nobody can read one visitor's own. The daily job reads it like anyone else, at the address that `site.yaml` gives, and keeps it in the day's file. Until the site is online, a day has no crowd. The league sets the crowd against every forecaster on its own city-days, apart from the rest. The Worker deletes bets after thirty days.

`places.json` holds the thirty cities. Every list in every file follows its order.

```sh
npm run dev -w @nepenthe/graded-forecast                     # after `node scripts/data.ts public/data [SITE]`, which the page reads
npm run build -w @nepenthe/graded-forecast                   # the page, its budget, and the last snapshot of its files
npm run acceptance -w @nepenthe/graded-forecast              # visits by mouse, touch and keys. They bring their own files
node tools/forecast/record-loop.ts SITE                      # from the root: the film and the picture on the project's card
```

`?city=mumbai` opens a city, and `#compare`, `#build`, `#play` or `#about` a page. On your own machine `?now=2026-12-28T10:00:00Z` sets the page's clock.

```sh
python3.12 -m venv .venv && . .venv/bin/activate
pip install -r job/requirements.txt
python -m pytest -q job/tests
python -m job.daily --archive ARCHIVE --site SITE            # ARCHIVE is a checkout of forecast-archive. Nothing is pushed
python -m job.monthly --archive ARCHIVE                      # this month's fits, if they are not there yet
python -m job.wide --day 2026-12-27 --site SITE              # the whole forecast. It reads about 810 MB
python -m job.backfill --to 2026-12-27 --cache CACHE --into ARCHIVE
python -m job.rivals --from 2024-03-01 --to 2026-12-27 --cache CACHE --into ARCHIVE
```

The workflow `forecast-job` runs the job three times a day from main and pushes each file as it is saved. From any other branch it writes to `forecast-archive-test`, which you make first as a copy of `forecast-archive`, and delete after the test. It fails, and GitHub sends an email, when there is no new run for 36 hours, a field comes in an unknown unit, a temperature is outside −30 to 55 °C, or a part of the job breaks. The forecasts are saved before anything else is tried, and a part that breaks does not stop the others.

**What is live.** A run counts as live when it was saved before 00:00 UTC of the day after it, which is 5:30 in the morning in India, the first hour that it is graded on. One saved later is marked `late` and counts as replayed. The other five weather models come out some hours after ECMWF's, so a day has a second file, `rivals`, which also holds what our larger models said. It keeps the same rules, and a day is live in the league only when both of its files were in time. A model whose file is broken at the source is `null` that day. A run with a part missing is left alone until it is twelve hours old, and is then saved with `null` for what no host has.

**Replays and live days are never mixed.** The room shows the replays first, and says so, until the live record holds 60 days. Then that comes first. The Board has both, one at a time.

**What it costs.** At the end of each run the job adds a line to `ledger.json` in the archive: its runs that day, their minutes on GitHub's machines, and the megabytes it read. The page's Ledger adds them up from the first live run on.

**Two grades.** The morning after, a day is graded from live airport reports and marked `early`. When NOAA's station files cover the whole day it is graded again and marked `final`. NOAA cuts its files in the middle of a day, so a file covers a day only when it has a report from a later one. A reading that the station file lacks keeps its live value.

**Rain** is read from the text of each airport report: rain, drizzle, snow or hail now or in the past hour. NOAA's own weather columns also count the forecast that ends many reports, such as `TEMPO 3000 TSRA`, so they are not used.

**Our corrections** learn from the two models' own misses. `team` is the best of them, and the one that the page shows as ours: the average of `grove`, some four hundred boosted trees, and `net`, two small neural networks. Both start from the plain average of all seven weather models and are told every feature in `clever.py`. `blend` is that average with each model's own recent miss taken off. The rest hear ECMWF's two models only. `running` is the AI model plus its average miss over the last 30 known days. `line` is a straight-line fit on both models for each city, hour and lead. `ours` is one set of boosted trees for all cities, on both models, their recent misses and the season. `half_band` is half the width of a band around our best forecast that should hold four outcomes in five. For rain, `usual` is how often it rains there at that time of year, `ours` a logistic fit for each city, and `trees` one set of trees for all. They are fitted again in the first run of each month, on what was known before the month began, and saved under `models`. A test shuffles every later outcome and expects the same answers. If the corrections break, the run is saved without them.

**The workshop** keeps three stretches of time apart. A model learns from the days before June 2025. Every try is scored on the practice months that follow, up to May 2026, on the same forecasts whatever is ticked. The months after that are the exam, for when a visitor has chosen. Two features, the day of the week and a roll of the dice, are there to be caught out.

**The best model was picked on the replays**, so they flatter it a little. The live record is the clean test.

**A gap is called real** when its 95% interval is clear of zero. Which model does better drifts slowly, so neighbouring days are no separate proof: days are drawn again in blocks of twenty, and each city's Diebold-Mariano test counts twenty days of likeness, where the paper would count at most four. Among the thirty cities, at most one call in ten is expected to be false.

Forecasts are based on data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF), [www.ecmwf.int](https://www.ecmwf.int), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They are reduced to thirty points and converted to °C and millimetres. GFS is NOAA's, and so are the runs of GraphCast, Aurora, Pangu-Weather and FourCastNet, which NOAA and Colorado State University's CIRA keep in a [public archive](https://registry.opendata.aws/aiwp/) with no restrictions on its use. Radford and others describe it in the Bulletin of the American Meteorological Society, 2025, [doi 10.1175/BAMS-D-24-0057.1](https://doi.org/10.1175/BAMS-D-24-0057.1). Only those outputs are used here, and none of the models themselves.
