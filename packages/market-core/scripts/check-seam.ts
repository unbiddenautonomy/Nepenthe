/**
 * Looks for a seam on a chart, where drawn history ends and the record begins. Usage: node scripts/check-seam.ts [--check] [--into=folder]
 * Every minute that a visitor sees was traded, so the seam can only lie between daily bars. It holds the days of the record against the
 * same days as drawn history would have them, prints each property of both, and asks a small classifier to tell them apart: by one day,
 * and by twenty days in a row. The plan's goal is that it is right less than 60% of the time. Nothing is traded for it, so it is quick.
 */
import { readFileSync } from 'node:fs';
import { join as path } from 'node:path';
import type { Bar } from '../src/bars.ts';
import { GhostRecord } from '../src/index.ts';
import { COMPANIES } from '../src/rulebook.ts';
import { dayIn } from '../src/world/history.ts';
import { worldOf } from '../src/world/world.ts';
import { later, link, spread, tellApart, type Seen } from './telling.ts';
import { about, mean, report } from './workers.ts';

const GOAL = 0.6, CLOSE = 0.5, TOGETHER = 20, GROUPS = 3, into = process.argv.find((a) => a.startsWith('--into='))?.slice('--into='.length) ?? new URL('../../dtx/public/ghost', import.meta.url).pathname;
const record = new GhostRecord(Buffer.from(JSON.parse(readFileSync(path(into, 'days.json'), 'utf8')) as string, 'base64')), world = worldOf(record.seed), { dates } = record;

/** One company's days, traded and drawn, each with the close before it. */
const sides = COMPANIES.map(({ volatility, turnover }, c) => {
  const places = dates.map((d) => world.placeOf(d)), drawn = [places[0]! - 1, ...places].map((p) => dayIn(world, p, c)), traded = dates.map((d) => record.day(d, c)!);
  const first = { ...drawn[0]!, close: record.closes(dates[0]!)![c]! };
  return { drawn, traded: [first, ...traded], volatility, usual: turnover * 100 };
});
/** What one bar looks like to somebody who knows the company: its moves in usual days, and its trade in usual days' worth. */
function looks({ open, high, low, close, volume }: Bar, before: Bar, volatility: number, usual: number): Record<string, number> {
  const top = Math.max(open, close), foot = Math.min(open, close), of = (a: number, b: number) => Math.log(a / b) / volatility;
  return { 'gap from the close before': of(open, before.close), 'move': of(close, before.close), 'body': Math.abs(of(close, open)), 'range': Math.log(Math.max(0.05, of(high, low))), 'wick over': of(high, top), 'wick under': of(foot, low), 'volume': Math.log(volume * close / usual) };
}
const SIDES = ['traded', 'drawn'] as const, bars = { traded: sides.map((s) => s.traded.slice(1).map((b, i) => looks(b, s.traded[i]!, s.volatility, s.usual))), drawn: sides.map((s) => s.drawn.slice(1).map((b, i) => looks(b, s.drawn[i]!, s.volatility, s.usual))) };
/** What so many days in a row look like. */
function stretch(days: Record<string, number>[]): Record<string, number> {
  const of = (n: string) => days.map((d) => d[n]!), moves = of('move'), sizes = moves.map(Math.abs), out: Record<string, number> = {};
  for (const n of Object.keys(days[0]!)) { out[n] = mean(of(n)); out[`${n}, spread`] = spread(of(n)); }
  return { ...out, 'move, one after': later(moves, 1), 'size of move, one after': later(sizes, 1), 'range, one after': later(of('range'), 1), 'volume, one after': later(of('volume'), 1), 'volume with range': link(of('volume'), of('range')), 'gap with body': link(of('gap from the close before'), moves), 'wick with wick': link(of('wick over'), of('wick under')) };
}
const { want, done } = report();
console.log(`${dates.length} days of all ${COMPANIES.length} companies, from ${dates[0]!} to ${dates.at(-1)!}, as traded and as drawn`);

/** Groups are stretches of time, so nothing is asked about a day whose neighbour was learned from, but at two edges. */
const groupOf = (i: number, n: number): number => Math.min(GROUPS - 1, Math.floor(i / n * GROUPS));
const one = (): Seen[] => SIDES.flatMap((k) => bars[k].flatMap((c) => c.map((x, i) => ({ x, traded: k === 'traded', group: groupOf(i, c.length) }))));
const many = (): Seen[] => SIDES.flatMap((k) => bars[k].flatMap((c) => { const n = Math.floor(c.length / TOGETHER); return Array.from({ length: n }, (_, i) => ({ x: stretch(c.slice(i * TOGETHER, (i + 1) * TOGETHER)), traded: k === 'traded', group: groupOf(i, n) })); }));
/** Each property of both, and how far apart they lie in their own spread. */
function table(head: string, seen: readonly Seen[]): number {
  console.log(`${head.padEnd(32)}  traded          drawn           apart`);
  return Math.max(...Object.keys(seen[0]!.x).map((n) => {
    const [a, b] = [true, false].map((t) => seen.filter((s) => s.traded === t).map((s) => s.x[n]!)) as [number[], number[]], gap = (mean(b) - mean(a)) / Math.sqrt((spread(a) ** 2 + spread(b) ** 2) / 2);
    console.log(`${n.padEnd(32)}${[a, b].map((x) => `${mean(x).toFixed(3).padStart(8)} ±${spread(x).toFixed(3)}`).join('  ')}${gap.toFixed(2).padStart(8)}`);
    return Math.abs(gap);
  }));
}
for (const [what, seen] of [['one day', one()], [`${TOGETHER} days in a row`, many()]] as const) {
  console.log('');
  const apart = table(what, seen);
  want(`each property of ${what} is close`, apart < CLOSE, `the furthest is ${apart.toFixed(2)} of its own spread apart`);
  const told = tellApart(seen), [m, by] = about(told);
  want(`nobody can tell where history ends, by ${what}`, m < GOAL, `a classifier is right about ${(100 * m).toFixed(1)}% ±${(100 * by).toFixed(1)} of ${seen.length} it has not seen. A coin gets 50%, and the goal is under ${100 * GOAL}%`);
}
done();
