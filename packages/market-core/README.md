# Market core

A simulated market with no screen: six tickers, an order book each, and a crowd of 234 simulated traders. The same seed and inputs give the same day, trade for trade, in every browser. The newsroom is its first user.

```ts
import { openDay, RULESET } from '@nepenthe/market-core';
const market = openDay({ ruleset: RULESET, seed: 'k3f9q1', wire: 'normal' });
market.submit({ type: 'order', ticker: 'CLUB', side: 'buy', kind: 'market', qty: 500 });
market.step(10); // one second
market.view.quote('CLUB');
```

| Command | Does |
| --- | --- |
| `npm run build` | Checks the build rules and the types |
| `npm test` | The maths, the book, the day and the golden days |
| `npm run calibrate -- 500 --check` | Measures the crowd against the plan's table, about 40 seconds |
| `npm run check-news -- 200 --check` | Measures what news does to prices against the ghost, about two minutes |
| `npm run browsers` | Runs the golden days in Chromium, Firefox and WebKit |
| `npm run speed` | Times fifty-two books in the same three engines. `-- build` writes the page that times a phone |
| `npm run golden` | Writes the golden days after `RULESET` is raised |

## Rules

- Any change to what a seed produces raises `RULESET` in `src/day.ts` and rewrites the golden days in the same commit.
- Nothing in `src` uses approximated maths, the random function, a clock or `**`. `scripts/check-rules.ts` stops the build.
- `src/hidden.ts` holds what traders may not know. Only tests, the ghost and the day writer import it.
- Every random draw comes from a named stream, and a trader spends the same draws whether or not it trades. That keeps two copies of a day comparable.
- The crowd's settings are in `src/crowd/settings.ts` and the news's in `src/news/settings.ts`. Change them, then run `calibrate` and `check-news`.
