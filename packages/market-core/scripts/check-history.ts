/**
 * Compares the history on a chart with the same days traded in full. Usage: node scripts/check-history.ts [days] [--check]
 * It prints each property of both, and then asks a small classifier to tell them apart. A person who could would see a seam
 * where history ends and today begins. The plan's goal is that it is right less than 60% of the time, which the work on
 * believability has still to reach. Until then `--check` only makes sure that the two drift no further apart.
 * Once the last thirty sessions are kept as they were played, only the single bars of older days are drawn.
 */
import { MINUTES, MinuteBars, type Bar } from '../src/bars.ts';
import { makeDay } from '../src/day.ts';
import { hidden } from '../src/hidden.ts';
import { DAY_TICKS, RULESET } from '../src/index.ts';
import { COMPANIES } from '../src/rulebook.ts';
import { dayIn, minutesIn } from '../src/world/history.ts';
import { LOADS } from '../src/world/loads.ts';
import { worldOf } from '../src/world/world.ts';
import { sessionOf } from './sessions.ts';
import { daysAsked, mean, onEveryCore, report } from './workers.ts';

const days = daysAsked(20), SEED = 'history', GOAL = 0.6, FOR_NOW = 0.91;

const spread = (x: number[]) => { const m = mean(x); return Math.sqrt(mean(x.map((v) => (v - m) ** 2))); };
const link = (x: number[], y: number[]) => { const a = mean(x), b = mean(y); return mean(x.map((v, i) => (v - a) * (y[i]! - b))) / (spread(x) * spread(y) || 1); };
const later = (x: number[], by: number) => link(x.slice(0, -by), x.slice(by));

/** What a chart of one company's day looks like. Moves are in the company's usual minutes, and volumes in its usual minute's. */
function looks(bars: Bar[], minute: number, usual: number): Record<string, number> {
  const inside = bars.slice(1, -1), closes = bars.map((b) => Math.log(b.close) / minute), moves = closes.slice(1).map((c, i) => c - closes[i]!).slice(0, -1), sizes = moves.map(Math.abs);
  const over = inside.map((b) => Math.log(b.high / Math.max(b.open, b.close)) / minute), under = inside.map((b) => Math.log(Math.min(b.open, b.close) / b.low) / minute);
  const ranges = inside.map((b) => Math.log(b.high / b.low) / minute), volumes = inside.map((b) => Math.log(b.volume / usual));
  const high = Math.max(...bars.map((b) => b.high)), low = Math.min(...bars.map((b) => b.low)), sum = (x: number[]) => x.reduce((a, b) => a + b, 0);
  return {
    'minute move': spread(moves), 'its fourth power': mean(moves.map((m) => m ** 4)) / mean(moves.map((m) => m * m)) ** 2, 'one after another': later(moves, 1), 'five after': later(moves, 5),
    'its size, one after': later(sizes, 1), 'gap to the next': spread(inside.slice(1).map((b, i) => Math.log(b.open / inside[i]!.close) / minute)), 'body': spread(inside.map((b) => Math.log(b.close / b.open) / minute)),
    'wick over': mean(over), 'wick under': mean(under), 'spread of wicks': spread(over), 'wick with body': link(over, inside.map((b) => Math.abs(Math.log(b.close / b.open)))), 'wick with wick': link(over, under),
    'range': mean(ranges), 'range, one after': later(ranges, 1), 'volume': mean(volumes), 'spread of volume': spread(volumes), 'volume, one after': later(volumes, 1), 'volume with range': link(volumes, ranges),
    'first minute': Math.log(bars[0]!.volume / usual), 'last minute': Math.log(bars.at(-1)!.volume / usual), 'last minute’s range': Math.log(bars.at(-1)!.high / bars.at(-1)!.low) / minute,
    'the day’s range': Math.log(high / low) / minute / Math.sqrt(MINUTES), 'the day’s volume': Math.log(sum(bars.map((b) => b.volume)) / usual / MINUTES),
  };
}

const all = (await onEveryCore(import.meta.url, days, (n) => {
  const { date, place, session: { storms, busy } } = sessionOf(SEED, n), world = worldOf(SEED);
  const market = makeDay({ ruleset: RULESET, seed: SEED, date, wire: 'normal' }, { checkpoints: false }); market.step(DAY_TICKS);
  const truth = hidden(market);
  return COMPANIES.map(({ id, volatility, turnover }, i) => {
    const live = new MinuteBars(date), minute = volatility * storms[i]! * Math.sqrt(LOADS[i]!.day / MINUTES), usual = turnover * 100 * busy[i]! / world.worth(i, place, 'opens') / MINUTES;
    for (const t of market.view.trades(id, 0)) live.add(t.tick, t.px, t.qty);
    const day = dayIn(world, place, i);
    return { live: looks(live.bars, minute, usual), sketch: looks(minutesIn(world, place, i), minute, usual), range: Math.log(day.high / day.low) / minute / Math.sqrt(MINUTES), volume: Math.log(day.volume / usual / MINUTES), minutes: live.bars.length, off: Math.abs(truth.fair(id) / world.worth(i, place, 'closes') - 1) };
  });
})).flat();
const { want, done } = report(), names = Object.keys(all[0]!.live), at = (k: 'live' | 'sketch', name: string) => all.map((a) => a[k][name]!);

console.log(`${days} days of all ${COMPANIES.length} companies, traded and drawn\n\n${'one company’s day'.padEnd(22)}  traded          drawn           apart`);
const apart = names.map((name) => {
  const a = at('live', name), b = at('sketch', name), gap = (mean(b) - mean(a)) / Math.sqrt((spread(a) ** 2 + spread(b) ** 2) / 2);
  console.log(`${name.padEnd(22)}${[a, b].map((x) => `${mean(x).toFixed(3).padStart(8)} ±${spread(x).toFixed(3)}`).join('  ')}${gap.toFixed(2).padStart(8)}`);
  return Math.abs(gap);
});
const one = { range: all.map((a) => a.range), volume: all.map((a) => a.volume) }, full = { range: at('live', 'the day’s range'), volume: at('live', 'the day’s volume') };
for (const k of ['range', 'volume'] as const) console.log(`a day as one bar: ${k.padEnd(8)} ${[full[k], one[k]].map((x) => `${mean(x).toFixed(3)} ±${spread(x).toFixed(3)}`).join(' traded, ')} drawn`);

/** Logistic regression on every property and its square, learned on two days of three and asked about the third. */
function tellApart(): number {
  const rows = all.flatMap((a, i) => (['live', 'sketch'] as const).map((k) => ({ x: names.map((n) => a[k][n]!), y: k === 'live' ? 1 : 0, test: Math.floor(i / COMPANIES.length) % 3 === 0 })));
  const learn = rows.filter((r) => !r.test), middle = names.map((_, j) => mean(learn.map((r) => r.x[j]!))), wide = names.map((_, j) => spread(learn.map((r) => r.x[j]!)) || 1);
  const seen = (x: number[]) => { const z = x.map((v, j) => Math.max(-4, Math.min(4, (v - middle[j]!) / wide[j]!))); return [1, ...z, ...z.map((v) => v * v - 1)]; };
  const xs = learn.map((r) => seen(r.x)), w = new Array<number>(2 * names.length + 1).fill(0), score = (x: number[]) => x.reduce((a, v, j) => a + v * w[j]!, 0);
  for (let round = 0; round < 600; round++) {
    const step = new Array<number>(w.length).fill(0);
    xs.forEach((x, i) => { const miss = learn[i]!.y - 1 / (1 + Math.exp(-score(x))); x.forEach((v, j) => { step[j]! += miss * v; }); });
    for (let j = 0; j < w.length; j++) w[j]! += 0.5 * step[j]! / xs.length - 0.0005 * w[j]!;
  }
  const test = rows.filter((r) => r.test);
  return mean(test.map((r) => Number((score(seen(r.x)) > 0 ? 1 : 0) === r.y)));
}
console.log('');
want('a traded day ends where the world says', all.every((a) => a.off < 1e-9), 'so the next one starts from there');
want('every minute has a bar', all.every((a) => a.minutes === MINUTES), `${MINUTES} on each day traded`);
want('each property is close', Math.max(...apart) < 0.5, `the furthest is ${Math.max(...apart).toFixed(2)} of its own spread apart`);
const told = tellApart();
want('history is no easier to tell from trading', told < FOR_NOW, `a classifier is right about ${(100 * told).toFixed(1)}% of days it has not seen. A coin gets 50%, and the goal of under ${100 * GOAL}% is ${told < GOAL ? 'met' : 'not met yet'}`);
want('an old day fits in one bar', Math.abs(mean(one.range) / mean(full.range) - 1) < 0.05 && Math.abs(mean(one.volume) - mean(full.volume)) < 0.05, `its range is ${(mean(one.range) / mean(full.range)).toFixed(2)} of a traded day's, and its volume ${Math.exp(mean(one.volume) - mean(full.volume)).toFixed(2)}`);
done();
