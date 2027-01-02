/**
 * Every company side by side: how each stands against its own past, the map of them by weight, the lists of movers, and how the
 * sectors turn around the market. All of it is counted from prices and trades, and none of it needs a model.
 */
import type { Before, Headline, Instrument, Paise, Quote, Time } from '../contract/feed.ts';

/** Sessions in a week and in a month of trading. */
export const WEEK = 5, MONTH = 20;
/** Trade is held against what is usual only after so many minutes, because the opening auction alone says little. */
const SETTLED = 5, MINUTE = 60;

/** How one company stands now. Changes are in percent, and money is in paise. */
export interface Stand {
  id: string; last: Paise; change: number; week?: number; month?: number;
  volume: number; value: Paise;
  /** Times as much trade as is usual by now. Left out while it is too early to say, or when nobody knows what is usual. */
  busy?: number;
  /** The day so far, which is nothing before the first trade. */
  day?: { high: Paise; low: Paise };
  /** Where it has gone beyond its last month or its last year, and how far in percent. */
  beyond?: { of: 'month' | 'year'; way: 1 | -1; by: number };
  /** Lines of the wire about it today. */
  lines: number;
}

/** Shares that have usually changed hands by a time of today. It goes straight from each time that was counted to the next. */
export function usualBy({ usual }: Pick<Before, 'usual'>, now: Time): number | undefined {
  const first = usual[0], settled = usual[1];
  if (!first || !settled || now < first[0] - MINUTE + SETTLED * MINUTE) return undefined;
  const next = usual.findIndex(([time]) => time > now);
  if (next < 0) return usual.at(-1)![1];
  const [to, more] = usual[next]!, [from, had] = usual[next - 1] ?? [first[0] - MINUTE, 0];
  return had + (more - had) * (now - from) / (to - from);
}
const moved = (now: Paise, then: Paise | undefined): number | undefined => (then ? (now / then - 1) * 100 : undefined);

export function standOf({ id, previousClose }: Instrument, q: Quote | undefined, before: Before | undefined, now: Time, lines: number): Stand {
  const last = q?.last || previousClose, usual = before && usualBy(before, now), volume = q?.volume ?? 0, { closes } = before ?? { closes: [] }, week = moved(last, closes.at(-WEEK)), month = moved(last, closes.at(-MONTH));
  const beyond = (['year', 'month'] as const).map((of): Stand['beyond'] => { const s = before?.[of]; return !s || !q?.high ? undefined : last > s.high ? { of, way: 1, by: (last / s.high - 1) * 100 } : last < s.low ? { of, way: -1, by: (1 - last / s.low) * 100 } : undefined; }).find(Boolean);
  return { id, last, change: (last / previousClose - 1) * 100, volume, value: q?.value ?? 0, lines, ...(week === undefined ? {} : { week }), ...(month === undefined ? {} : { month }), ...(usual ? { busy: volume / usual } : {}), ...(q?.high ? { day: { high: q.high, low: q.low } } : {}), ...(beyond ? { beyond } : {}) };
}
/** How many lines of the wire there are about each name. */
export function linesOn(news: readonly Headline[]): Map<string, number> { const many = new Map<string, number>(); for (const { instrument } of news) if (instrument) many.set(instrument, (many.get(instrument) ?? 0) + 1); return many; }

/* The map. */

/** What the map is coloured by. A `both` lens goes two ways from a middle, and a `one` lens only has more or less of it. */
export interface HeatLens { name: string; title: string; way: 'both' | 'one'; /** The value at which the colour is full. */ full: number; of(s: Stand): number | undefined }
const CRORE = 1e9;
export const HEATS: readonly HeatLens[] = [
  { name: 'Today', title: 'Change since yesterday’s close', way: 'both', full: 2, of: (s) => s.change },
  { name: 'Week', title: 'Change over five sessions', way: 'both', full: 5, of: (s) => s.week },
  { name: 'Month', title: 'Change over twenty sessions', way: 'both', full: 10, of: (s) => s.month },
  { name: 'Busy', title: 'Trade today against what is usual by this time', way: 'one', full: 3, of: (s) => s.busy },
  { name: 'Traded', title: 'Rupees that changed hands today', way: 'one', full: 1000 * CRORE, of: (s) => s.value },
  { name: 'News', title: 'Lines of the wire about it today', way: 'one', full: 4, of: (s) => s.lines },
];
export const heatAt = (kept: string | undefined): HeatLens => HEATS.find((h) => h.name === kept) ?? HEATS[0]!;
/** How strong a colour is, from 0 to 1. */
export const strengthOf = (lens: HeatLens, value: number | undefined): number => (value === undefined ? 0 : Math.min(1, Math.abs(value) / lens.full));

export interface Box { x: number; y: number; w: number; h: number }
/**
 * Divides a box among some weights, each as close to a square as it gets. The largest come first and the order is kept, so a weight that
 * does not change keeps its place. It is the squarified treemap of Bruls, Huizing and van Wijk.
 */
export function divide(weights: readonly number[], box: Box): Box[] {
  const all = weights.reduce((a, n) => a + n, 0), out: Box[] = [], scale = all ? box.w * box.h / all : 0;
  let { x, y, w, h } = box, at = 0;
  /** How far from a square the worst of a row is, when its areas lie along a side. */
  const worst = (row: readonly number[], side: number) => { const sum = row.reduce((a, n) => a + n, 0); return Math.max(...row.map((n) => Math.max(side * side * n / (sum * sum), sum * sum / (side * side * n)))); };
  while (at < weights.length) {
    const side = Math.min(w, h), row = [weights[at]! * scale];
    while (at + row.length < weights.length && worst([...row, weights[at + row.length]! * scale], side) <= worst(row, side)) row.push(weights[at + row.length]! * scale);
    const deep = side ? row.reduce((a, n) => a + n, 0) / side : 0;
    let along = 0;
    for (const area of row) { const long = deep ? area / deep : 0; out.push(w >= h ? { x, y: y + along, w: deep, h: long } : { x: x + along, y, w: long, h: deep }); along += long; }
    if (w >= h) { x += deep; w -= deep; } else { y += deep; h -= deep; }
    at += row.length;
  }
  return out;
}
/** Room for an industry's name over its companies, and the least box that gets one, in pixels. */
export const HEADING = 17;
const LEAST = { w: 74, h: 58 };
export interface Patch extends Box { name: string; headed: boolean; tiles: (Box & { id: string })[] }
/** The companies in their industries, each industry and each company as large as its weight in the index. */
export function patches(shares: readonly Instrument[], w: number, h: number): Patch[] {
  const groups = new Map<string, Instrument[]>();
  for (const i of [...shares].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))) { const mine = groups.get(i.industry); if (mine) mine.push(i); else groups.set(i.industry, [i]); }
  const sum = (all: readonly Instrument[]) => all.reduce((a, i) => a + (i.weight ?? 0), 0), ordered = [...groups].sort((a, b) => sum(b[1]) - sum(a[1]));
  return divide(ordered.map(([, all]) => sum(all)), { x: 0, y: 0, w, h }).map((box, k): Patch => {
    const [name, all] = ordered[k]!, headed = box.w >= LEAST.w && box.h >= LEAST.h, top = headed ? HEADING : 0;
    return { ...box, name, headed, tiles: divide(all.map((i) => i.weight ?? 0), { x: box.x, y: box.y + top, w: box.w, h: box.h - top }).map((tile, n) => ({ ...tile, id: all[n]!.id })) };
  });
}
/** The tile that an arrow key goes to: the nearest one whose middle lies that way. */
export function beside(tiles: readonly (Box & { id: string })[], from: string, way: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'): string | undefined {
  const at = tiles.find((t) => t.id === from);
  if (!at) return tiles[0]?.id;
  const across = way === 'ArrowLeft' || way === 'ArrowRight', sign = way === 'ArrowRight' || way === 'ArrowDown' ? 1 : -1, mid = (t: Box) => [t.x + t.w / 2, t.y + t.h / 2] as const, [x, y] = mid(at);
  const far = (t: Box) => { const [tx, ty] = mid(t), ahead = (across ? tx - x : ty - y) * sign, aside = Math.abs(across ? ty - y : tx - x); return ahead > 1 ? ahead + 2 * aside : Infinity; };
  const next = tiles.reduce<{ id: string; far: number }>((best, t) => { const d = t.id === from ? Infinity : far(t); return d < best.far ? { id: t.id, far: d } : best; }, { id: '', far: Infinity });
  return next.id || undefined;
}

/* The movers. */

export const MOVERS = ['Gainers', 'Losers', 'Most traded', 'Busy', 'Breakouts', 'At the edge'] as const;
export type Mover = (typeof MOVERS)[number];
/** How many names a list holds. */
export const MOST = 10;
/** A company is at the edge of its day within this share of the day's range, once the day has ranged this far in percent. */
const EDGE = 0.1, RANGED = 0.4;
/** Trade worth calling busy, in times the usual. */
const BUSY = 1.3;
/** How close a price is to the end of its day's range that it is nearer to, from 0 at that end to 1 at the other. */
export function edgeOf({ day, last }: Stand): { way: 1 | -1; near: number; off: number } | undefined {
  if (!day || (day.high / day.low - 1) * 100 < RANGED) return undefined;
  const wide = day.high - day.low, top = (day.high - last) / wide, way = top <= 0.5 ? 1 : -1;
  return { way, near: way > 0 ? top : 1 - top, off: way > 0 ? (1 - last / day.high) * 100 : (last / day.low - 1) * 100 };
}
/** The names on a list, those with the most of it first. */
export function moversOn(list: Mover, all: readonly Stand[]): Stand[] {
  const most = (of: (s: Stand) => number | undefined, least = -Infinity) => all.flatMap((s) => { const n = of(s); return n === undefined || n <= least ? [] : [[s, n] as const]; }).sort((a, b) => b[1] - a[1]).slice(0, MOST).map(([s]) => s);
  switch (list) {
    case 'Gainers': return most((s) => s.change, 0);
    case 'Losers': return most((s) => -s.change, 0);
    case 'Most traded': return most((s) => s.value, 0);
    case 'Busy': return most((s) => s.busy, BUSY);
    case 'Breakouts': return most((s) => s.beyond?.by);
    case 'At the edge': return most((s) => { const e = edgeOf(s); return e && e.near <= EDGE ? -e.near : undefined; });
  }
}
/** What to say when a list is empty. */
export const NOBODY: Record<Mover, string> = {
  'Gainers': 'No company is up today.', 'Losers': 'No company is down today.', 'Most traded': 'Nothing has traded yet.',
  'Busy': 'No company trades a third more than is usual by now. It takes five minutes of trading to say.',
  'Breakouts': 'Every company is inside the range of its last twenty sessions.', 'At the edge': 'No company is close to its high or its low of the day.',
};

/* The sectors, around the market. */

/** Sessions that a sector is held against the market over, those that say whether it gains, and the days that its trail goes back. */
export const ROUND = { over: 60, lately: 5, trail: 5 };
export interface Place { /** How far it has run ahead of the market, against where the two stood on average over the last sessions, in percent. */ ahead: number; /** How much of that came in the last week. */ gains: number }
export const QUARTERS = ['Leading', 'Weakening', 'Lagging', 'Improving'] as const;
export const quarterOf = ({ ahead, gains }: Place): (typeof QUARTERS)[number] => (ahead >= 0 ? (gains >= 0 ? 'Leading' : 'Weakening') : gains >= 0 ? 'Improving' : 'Lagging');
/** Where a sector stands around the market now, and on each of the days before, the oldest first. Nothing when too few days are known. */
export function roundOf(closes: readonly Paise[], now: Paise, market: readonly Paise[], marketNow: Paise): Place[] | undefined {
  const { over, lately, trail } = ROUND, many = Math.min(closes.length, market.length), all = [...Array.from({ length: many }, (_, i) => Math.log(closes[closes.length - many + i]! / market[market.length - many + i]!)), Math.log(now / marketNow)];
  if (all.length < over + lately + trail + 1) return undefined;
  const ahead = (i: number) => (all[i]! - all.slice(i - over, i).reduce((a, n) => a + n, 0) / over) * 100;
  return Array.from({ length: trail + 1 }, (_, k): Place => { const i = all.length - 1 - trail + k; return { ahead: ahead(i), gains: ahead(i) - ahead(i - lately) }; });
}
