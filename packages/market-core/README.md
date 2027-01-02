# Market core

A simulated market with no screen: fifty companies, an order book each, and over 2,500 simulated traders, on the National Stock Exchange's own hours and rules. The same seed, date and orders give the same day, trade for trade, in every browser. The desk is its user.

```ts
import { openDay, openHistory, HOURS, RULESET } from '@nepenthe/market-core';
const market = openDay({ ruleset: RULESET, seed: 'k3f9q1', date: '2026-12-24', wire: 'normal' });
market.step(HOURS.opens + 60); // one tick is one second, and tick 0 is 09:00
market.submit({ type: 'order', ticker: 'RELIANCE', side: 'buy', kind: 'market', qty: 500 });
market.step(1);
market.view.quote('RELIANCE'); // prices are whole paise
const before = market.fork(HOURS.opens); // the same day, taken back to the open
openHistory('k3f9q1', '2026-12-24').minutes('RELIANCE', 30); // the sessions before it, minute by minute
```

| Folder | Holds |
| --- | --- |
| `rulebook/` | Hours, ticks, bands, lots, margins, charges, holidays and the fifty companies, each with its source and the day it was read |
| `src/` | The book, the exchange's sessions, the crowd, the news, and the day that holds them |
| `src/world/` | What every company was worth on every date since January 2024, and the history a chart draws from it |
| `scripts/` | The build rules, and the tools that measure the market |
| `speed/` | A page that times the market on a phone or a laptop |

| Command | Does | Takes, on four cores |
| --- | --- | --- |
| `npm run build` | Checks the build rules, the rulebook's sources and the types | 10 seconds |
| `npm test` | The maths, the rulebook, the book, the sessions, the news and the golden days | A minute |
| `npm run calibrate -- 20 --check` | Measures the crowd in each company on days with no news | A minute |
| `npm run believable -- 12 --check` | Measures whether the market behaves as real ones do: fat tails, calm and lively spells, large orders that move the price by the square root of their size, leaders that lead. `--only=tapes`, `impact` or `whole` runs one part | Two minutes |
| `npm run check-news -- 200 --check` | Measures what news does to prices, against the ghost | Four minutes. 40 days give an answer in one |
| `npm run check-history -- 20 --check` | Compares the history on a chart with the same days traded in full | A minute |
| `npm run check-seam -- --check` | Looks for a seam where drawn days end and kept ones begin | Seconds |
| `npm run ghost -- trade --from=2026-11-02 --to=2027-12-31 --work=folder` | Trades the year of free play, one day after another, and goes on where it stopped | An hour |
| `npm run ghost -- write --work=folder` | Writes that year for the desk, into `packages/dtx/public/ghost` | Seconds |
| `npm run ghost -- check 4 --check` | Trades a few of those days again and holds them against the files | A minute |
| `npm run browsers` | Runs the golden days, and three kept ones, in Chromium, Firefox and WebKit | A minute for each |
| `npm run speed` | Times the market in the same three. `-- build` writes the page that times a phone | A minute for each |
| `npm run golden` | Writes the golden days after `RULESET` is raised. The year of free play has to be traded again too | A minute |

## Rules

- Any change to what a seed produces raises `RULESET` in `src/day.ts` and rewrites the golden days in the same commit.
- No hour, date, tick, lot or rate stands in the code. They come from `rulebook/`, and the build stops on a value with no source and warns about one read over 120 days ago.
- Nothing in `src` uses approximated maths, the random function, a clock or `**`. `scripts/check-rules.ts` stops the build.
- A day's state holds data and no functions, so all of it can be copied. That is what checkpoints, forks and ghosts are.
- `src/hidden.ts` holds what traders may not know. Only tests, tools, the ghost and the day writer import it.
- Every random draw comes from a named stream, and a trader spends the same draws whether or not it trades. That keeps two copies of a day comparable.
- The crowd's settings are in `src/crowd/settings.ts` and the news's in `src/news/settings.ts`. Change them, then run `calibrate`, `believable`, `check-news` and `check-history`.
- Twenty-four institutions hold the market. `src/world/institutions.ts` settles what each of them wants on every session, from the world's seed alone, and `src/crowd/hands.ts` works it in small parts over days. Nothing anybody trades changes what they want. They are kinds of fund, and no real firm is meant by any.
- `src/orders.ts` writes down every order of an institution, a day trader, a pairs trader, a trading desk and the spoofer, and how it ended. `tests/players.test.ts` checks that an institution's orders add up to its plan, and that what the spoofer pulled is written down as pulled.
- `src/world/wildcards.ts` deals about one session in four something rare. `off: ['wildcards']` leaves it out of a day.
- Machines hear a headline in a second or two, newswire readers within half a minute and everyone else over minutes. People make too little of what an exchange publishes, so it drifts for days, and too much of talk, so it comes back.
- A seed is one world. Its companies are worth the same on a date whichever day is opened, and each passes through its rulebook level on `levelsOn`.
- Seven outside causes move the market, and `rulebook/cues.json` says where each starts. `src/world/settings.ts` holds what each does to which company, the five kinds of weather, the four shapes a season may take, and how results, the central bank, the budget and the month's sales of cars move prices. `tests/causes.test.ts` checks that every link shows in the prices.
- A company tells its results once a quarter, in hours or after the close, and what it was expected to tell is known ahead. Percentages only: no line states revenue or profit in rupees.
- `src/xray.ts` says what moved each share's worth, as logarithms that add up, and the weather a day was drawn in. Nothing else may.
- A day is played order by order, and always ends worth what the world says, so the next one starts from there. Earlier days are drawn from the same path with the marks that trading leaves, set in `src/world/settings.ts`. Change the crowd, then run `check-history`.
- `src/record/` packs the year of free play. `days.json` holds every daily bar, every tape's fingerprint and the evening's papers, and is committed. The minutes come to 25 MB, so they are written beside it and not committed, and without them the last thirty sessions are drawn. A day with `closes` opens from where the day before really closed, so a year is one chain.
- `src/breadth.ts` counts the crowd of companies minute by minute: how many are up, how many are above their own average price, how far apart they lie and how far they move together over half an hour. `days.json` keeps the same figures at the end of every half hour of every kept day, so that a desk can say what is usual.
- `days.json` also keeps how much of each company's trade is usually done by sixteen minutes of the day, which is what "twice as busy as usual" is counted against.
- A day can be run with some of the companies, which is how most of the tools measure. With `whole`, the others count as standing still in the index, so that one company's fall does not stop the market.
- `evening.ts` works out what is published when a day is over: what institutions bought and sold, the blocks, and the share of trade that was taken home.
- Every minute on a chart of free play was traded, so a seam can only lie between daily bars. `check-seam` shows that nobody can tell on which side of it a day is, by one day or by twenty.
- The makers quote ten prices each near the middle, and leave orders a good way out. Without those one large order emptied the book and traded with whatever old order lay below, for a second. `believable` counts such minutes and holds them against real ones.
- How far each company moves, how closely it follows the market and how much it trades come from one real year, and so does how closely an industry holds together. The shape of a day was measured on the minutes of 391 real sessions, and its last half hour on the 70 since the closing auction began, moved to where the close is now. `rulebook/sources.json` names the collection. Only totals and averages were taken, and no real price is in this repository.
- `check-cues` reads 500 daily closes off a chart in four worlds, and shows that each outside cause moves the companies its card names.
- `believable` can run in parts: `--part=3/20 --into=folder` works out one of twenty, and `--from=folder` reads them all. Every figure comes with an interval, taken from ten separate tenths of the days.
