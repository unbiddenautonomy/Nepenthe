# Market core

A simulated market with no screen: fifty companies, an order book each, and nearly 2,000 simulated traders, on the National Stock Exchange's own hours and rules. The same seed, date and orders give the same day, trade for trade, in every browser. The desk is its user.

```ts
import { openDay, HOURS, RULESET } from '@nepenthe/market-core';
const market = openDay({ ruleset: RULESET, seed: 'k3f9q1', date: '2026-12-24', wire: 'normal' });
market.step(HOURS.opens + 60); // one tick is one second, and tick 0 is 09:00
market.submit({ type: 'order', ticker: 'RELIANCE', side: 'buy', kind: 'market', qty: 500 });
market.step(1);
market.view.quote('RELIANCE'); // prices are whole paise
const before = market.fork(HOURS.opens); // the same day, taken back to the open
```

| Folder | Holds |
| --- | --- |
| `rulebook/` | Hours, ticks, bands, lots, margins, charges, holidays and the fifty companies, each with its source and the day it was read |
| `src/` | The book, the exchange's sessions, the crowd, the news, and the day that holds them |
| `scripts/` | The build rules, and the tools that measure the market |
| `speed/` | A page that times the market on a phone or a laptop |

| Command | Does | Takes, on four cores |
| --- | --- | --- |
| `npm run build` | Checks the build rules, the rulebook's sources and the types | 10 seconds |
| `npm test` | The maths, the rulebook, the book, the sessions, the news and the golden days | A minute |
| `npm run calibrate -- 20 --check` | Measures the crowd in each company on days with no news | A minute |
| `npm run check-news -- 200 --check` | Measures what news does to prices, against the ghost | Four minutes. 40 days give an answer in one |
| `npm run browsers` | Runs the golden days in Chromium, Firefox and WebKit | A minute for each |
| `npm run speed` | Times the market in the same three. `-- build` writes the page that times a phone | A minute for each |
| `npm run golden` | Writes the golden days after `RULESET` is raised | A minute |

## Rules

- Any change to what a seed produces raises `RULESET` in `src/day.ts` and rewrites the golden days in the same commit.
- No hour, date, tick, lot or rate stands in the code. They come from `rulebook/`, and the build stops on a value with no source and warns about one read over 120 days ago.
- Nothing in `src` uses approximated maths, the random function, a clock or `**`. `scripts/check-rules.ts` stops the build.
- A day's state holds data and no functions, so all of it can be copied. That is what checkpoints, forks and ghosts are.
- `src/hidden.ts` holds what traders may not know. Only tests, tools, the ghost and the day writer import it.
- Every random draw comes from a named stream, and a trader spends the same draws whether or not it trades. That keeps two copies of a day comparable.
- The crowd's settings are in `src/crowd/settings.ts` and the news's in `src/news/settings.ts`. Change them, then run `calibrate` and `check-news`.
- Each company opens at its level in the rulebook until the value path by date is built.
