/**
 * How the director runs a day for somebody who only watches: how long the day takes in real minutes, and what slowed it.
 * Usage: npm run pace -- [days] [first date]
 */
import { DAY_TICKS, tradingDay } from '@nepenthe/market-core';
import type { Cause, Tempo } from '../src/contract/feed.ts';
import { SimDesk } from '../src/market/desk.ts';
import { TEMPO } from '../src/market/director.ts';

const days = Number(process.argv[2] ?? 3), WATCHED = ['RELIANCE', 'HDFCBANK', 'INFY', 'ITC', 'TCS', 'SBIN'], STEP = 5;
let date = process.argv[3] ?? '2026-12-24';
const all = { quiet: 0, normal: 0, moment: 0, hold: 0 } satisfies Record<Tempo, number>, causes: Partial<Record<Cause['of'], number>> = {};
for (let d = 0; d < days; d++, date = tradingDay(date, 1)) {
  const desk = new SimDesk({ seed: 'open', date, wire: 'normal' }), { director, market: { view } } = desk, spent = { quiet: 0, normal: 0, moment: 0, hold: 0 } satisfies Record<Tempo, number>;
  let last: Cause | undefined, moments = 0;
  director.care({ names: WATCHED, levels: [] });
  while (view.tick < DAY_TICKS) {
    desk.run(STEP);
    director.look();
    spent[director.tempo()] += STEP;
    const { cause } = director;
    if (cause && cause !== last) { moments++; causes[cause.of] = (causes[cause.of] ?? 0) + 1; }
    last = cause;
  }
  const real = Object.entries(spent).reduce((a, [t, s]) => a + s / TEMPO[t as Tempo], 0) / 60;
  for (const t of Object.keys(spent) as Tempo[]) all[t] += spent[t];
  console.log(`${date}  ${real.toFixed(1)} minutes, ${moments} moments. ${Object.entries(spent).map(([t, s]) => `${t} ${(s / DAY_TICKS * 100).toFixed(1)}%`).join(', ')}`);
}
console.log(`Together: ${(Object.entries(all).reduce((a, [t, s]) => a + s / TEMPO[t as Tempo], 0) / 60 / days).toFixed(1)} minutes a day. ${Object.entries(all).map(([t, s]) => `${t} ${(s / DAY_TICKS / days * 100).toFixed(1)}%`).join(', ')}. ${JSON.stringify(causes)}`);
