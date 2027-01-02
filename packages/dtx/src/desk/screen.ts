/**
 * What can be asked of every name at once. A reading is a fact that the desk counts, or a line of a study. A condition sets a
 * reading against a number or against another reading, and a scan is a few conditions that must all hold. It is data and no
 * code, so a scan can be kept, sent and read back.
 */
import type { Before, Interval, Quote } from '../contract/feed.ts';
import { Running, type Study } from '../study/study.ts';
import { STUDIES, studyOf } from '../study/studies.ts';
import { listName } from './lists.ts';
import type { Stand } from './market.ts';

/** The bars that a study may be read on here. */
export const EVERY = ['1m', '5m', '15m', '1h', '1d'] as const satisfies readonly Interval[];
export type Every = (typeof EVERY)[number];
export const SECONDS: Record<Every, number> = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '1d': 86_400 };
const SPOKEN: Record<Every, string> = { '1m': '1-minute', '5m': '5-minute', '15m': '15-minute', '1h': 'hourly', '1d': 'daily' };

/** What a number is. A `level` is a price on the chart and `money` a distance between two. */
export type Kind = 'level' | 'money' | 'percent' | 'plain' | 'times' | 'shares' | 'crore' | 'count' | 'days';
/** All that a fact is read from. */
export interface Of { stand: Stand; quote?: Quote | undefined; previousClose: number; before?: Before | undefined; /** What the main index has done today, in percent. */ market?: number | undefined; /** Today's date. */ date: string }
interface FactAbout { name: string; /** In a word or two, over a column. */ head: string; kind: Kind; /** What it is, where its name does not say. */ what?: string; of(o: Of): number | undefined }

const CRORE = 1e9, DAY = 86_400_000, moved = (now: number | undefined, then: number | undefined): number | undefined => (now && then ? (now / then - 1) * 100 : undefined), part = (x: number, low: number, high: number): number | undefined => (high > low ? (x - low) / (high - low) * 100 : undefined);
export const FACTS = {
  price: { name: 'Price', head: 'Price', kind: 'level', of: ({ stand }) => stand.last / 100 },
  change: { name: 'Change today', head: 'Today', kind: 'percent', what: 'since yesterday’s close', of: ({ stand }) => stand.change },
  gap: { name: 'Gap at the open', head: 'Gap', kind: 'percent', what: 'from yesterday’s close to the first price', of: ({ quote, previousClose }) => moved(quote?.open, previousClose) },
  since: { name: 'Move since the open', head: 'Since open', kind: 'percent', of: ({ stand, quote }) => moved(stand.last, quote?.open) },
  average: { name: 'Distance from its average price', head: 'Off average', kind: 'percent', what: 'the average of every trade today', of: ({ stand, quote }) => (quote?.volume ? moved(stand.last, quote.value / quote.volume) : undefined) },
  ahead: { name: 'Ahead of the market today', head: 'Ahead', kind: 'percent', what: 'its change less the main index’s', of: ({ stand, market }) => (market === undefined ? undefined : stand.change - market) },
  week: { name: 'Change in a week', head: 'Week', kind: 'percent', what: 'five sessions', of: ({ stand }) => stand.week },
  month: { name: 'Change in a month', head: 'Month', kind: 'percent', what: 'twenty sessions', of: ({ stand }) => stand.month },
  busy: { name: 'Trade against usual', head: 'Busy', kind: 'times', what: 'what has traded by this time on other days', of: ({ stand }) => stand.busy },
  value: { name: 'Traded today', head: 'Traded', kind: 'crore', of: ({ stand }) => stand.value / CRORE },
  place: { name: 'Place in the day’s range', head: 'Day’s range', kind: 'percent', what: '0 is its low and 100 its high', of: ({ stand }) => stand.day && part(stand.last, stand.day.low, stand.day.high) },
  top: { name: 'Distance from its month’s high', head: 'Off high', kind: 'percent', what: 'above 0 once it has passed it', of: ({ stand, before }) => moved(stand.last, before?.month.high) },
  foot: { name: 'Distance from its month’s low', head: 'Off low', kind: 'percent', what: 'below 0 once it has broken it', of: ({ stand, before }) => moved(stand.last, before?.month.low) },
  year: { name: 'Place in the year’s range', head: 'Year’s range', kind: 'percent', what: '0 is its low and 100 its high', of: ({ stand, before }) => before && part(stand.last, Math.min(before.year.low, stand.day?.low ?? Infinity), Math.max(before.year.high, stand.day?.high ?? 0)) },
  lines: { name: 'Headlines today', head: 'Headlines', kind: 'count', of: ({ stand }) => stand.lines },
  results: { name: 'Days until its results', head: 'Results in', kind: 'days', of: ({ before, date }) => { const days = before?.results ? Math.round((Date.parse(before.results) - Date.parse(date)) / DAY) : -1; return days < 0 ? undefined : days; } },
} as const satisfies Record<string, FactAbout>;
export type Fact = keyof typeof FACTS;
export const FACT_KEYS = Object.keys(FACTS) as Fact[];
export const factOf = (key: Fact): FactAbout => FACTS[key];

export type Reading = { fact: Fact } | { study: string; line: number; with?: readonly number[]; every: Every };
export type StudyReading = Extract<Reading, { study: string }>;
/** A crossing is told for a few bars after it happened. */
export const IS = ['above', 'below', 'crossed above', 'crossed below'] as const;
export type Is = (typeof IS)[number];
export interface Condition { left: Reading; is: Is; right: Reading | number }
export interface Scan { name: string; all: readonly Condition[] }
/** The most conditions of a scan, and the most scans of a visitor's own. */
export const MOST = { conditions: 6, scans: 20 };
export const isStudy = (r: Reading | number): r is StudyReading => typeof r === 'object' && 'study' in r;

/** Studies that cannot be read this way: one that the desk counts better itself. */
const LEFT_OUT = new Set(['RVOL']);
export interface Choosable { study: Study; line: number; /** As it stands in a list. */ name: string }
/** Every line of every study that a condition may read. One that is drawn behind its bars tells of the past, and is left out. */
export const CHOOSABLE: readonly Choosable[] = STUDIES.filter((s) => !LEFT_OUT.has(s.key)).flatMap((study) => study.lines.flatMap((l, line) => ((l.shift ?? 0) < 0 ? [] : [{ study, line, name: study.lines.length > 1 && l.name.toLowerCase() !== study.short.toLowerCase() ? `${l.name}: ${study.name}` : study.name }])));
/** A line's own name in the middle of a sentence. Names made of capitals stay as they are. */
function lineName(name: string): string { return /^[A-Z][a-z]/.test(name) ? `${name[0]!.toLowerCase()}${name.slice(1)}` : name; }

export function kindOf(r: Reading): Kind {
  if (!isStudy(r)) return factOf(r.fact).kind;
  const s = studyOf(r.study)!;
  return s.as === 'price' ? (s.place === 'price' ? 'level' : 'money') : s.as;
}
/** Whether two readings can be set against each other: two prices on the chart, or two readings of one study. */
export const faces = (a: Reading, b: Reading): boolean => (kindOf(a) === 'level' && kindOf(b) === 'level') || (isStudy(a) && isStudy(b) && a.study === b.study);
/** The bars a condition is read on, when it has any. */
export const everyOf = ({ left, right }: Condition): Every | undefined => (isStudy(left) ? left.every : isStudy(right) ? right.every : undefined);
/** Only what has a past on bars can cross something, and both sides have to be on the same ones. */
export const canCross = ({ left, right }: Pick<Condition, 'left' | 'right'>): boolean => {
  const ours = isStudy(left) ? left.every : 'fact' in left && left.fact === 'price' && isStudy(right) ? right.every : undefined;
  return ours !== undefined && (typeof right === 'number' || (isStudy(right) ? right.every === ours : right.fact === 'price'));
};

/* Whether it holds. */

/** A reading of one name, some bars back. The price has a past only on somebody's bars, which `every` says. */
export type Value = (r: Reading, back: number, every: Every | undefined) => number | undefined;
/** Bars for which a crossing is new. */
export const NEW = 3;
/** Nothing when it cannot be said, because a reading is not there yet. */
export function holds(c: Condition, value: Value): boolean | undefined {
  const every = everyOf(c), side = (r: Reading | number, back: number) => (typeof r === 'number' ? r : value(r, back, every)), gap = (back: number) => { const d = (side(c.left, back) ?? NaN) - (side(c.right, back) ?? NaN); return d === d ? d : undefined; };
  if (c.is === 'above' || c.is === 'below') { const d = gap(0); return d === undefined ? undefined : c.is === 'above' ? d > 0 : d < 0; }
  const way = c.is === 'crossed above' ? 1 : -1;
  let known = false;
  for (let back = 0; back < NEW; back++) { const now = gap(back), was = gap(back + 1); if (now === undefined || was === undefined) continue; known = true; if (now * way > 0 && was * way <= 0) return true; }
  return known ? false : undefined;
}
/** Nothing while one of its readings is missing and none of the others rules the name out. */
export function fits({ all }: Scan, value: Value): boolean | undefined { let unsure = false; for (const c of all) { const so = holds(c, value); if (so === false) return false; unsure ||= so === undefined; } return unsure || !all.length ? undefined : true; }
export interface Found { /** Those that fit, the furthest along in its first condition before the rest. */ ids: string[]; /** How many names could not be read. */ unread: number }
export function foundBy(scan: Scan, ids: readonly string[], valueOf: (id: string) => Value): Found {
  const first = scan.all[0], on: [id: string, far: number][] = [];
  let unread = 0;
  for (const id of ids) { const value = valueOf(id), so = fits(scan, value); if (so === undefined) unread++; else if (so) on.push([id, (value(first!.left, 0, everyOf(first!)) ?? 0) * (first!.is.endsWith('above') ? -1 : 1)]); }
  return { ids: on.sort((a, b) => a[1] - b[1]).map(([id]) => id), unread };
}

/* In words. */

export interface Write { rupees(n: number): string; count(n: number): string }
const fixed = (n: number, places: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(places)).replace('-', '−');
export function written(kind: Kind, n: number, w: Write): string {
  switch (kind) {
    case 'level': case 'money': return `${n < 0 ? '−' : ''}₹${w.rupees(Math.abs(n))}`;
    case 'percent': return `${fixed(n, 2)}%`;
    case 'times': return `${fixed(n, 1)}×`;
    case 'crore': return `₹${w.count(Math.round(n))} cr`;
    case 'shares': case 'count': return w.count(Math.round(n));
    case 'days': return `${n} day${n === 1 ? '' : 's'}`;
    case 'plain': return fixed(n, Math.abs(n) < 2 ? 2 : 1);
  }
}
/** What a reading is called. Bars are named only once in a condition, so they can be left to the other side. */
export function called(r: Reading, bars = true): string {
  if (!isStudy(r)) return factOf(r.fact).name;
  const study = studyOf(r.study)!, { inputs } = new Running(study, r.with), line = study.lines[r.line]!;
  return `${bars ? `${SPOKEN[r.every]} ` : ''}${study.short}${inputs.length ? ` ${inputs.join(' ')}` : ''}${study.lines.length > 1 && line.name !== study.short ? `, ${lineName(line.name)}` : ''}`;
}
/** The same in a word or two, over a column of numbers. */
export const headOf = (r: Reading): string => (isStudy(r) ? called(r, false) : factOf(r.fact).head);
const upper = (text: string): string => `${text[0]!.toUpperCase()}${text.slice(1)}`;
/** `Change today above 2%`, `Daily RSI 14 below 30`, `15-minute EMA 20 crossed above EMA 50`. */
export function said(c: Condition, w: Write): string {
  const { left, right, is } = c, same = isStudy(left) && isStudy(right) && left.every === right.every;
  return upper(`${called(left)} ${is} ${typeof right === 'number' ? written(kindOf(left), right, w) : isStudy(right) ? called(right, !same) : 'its price'}`);
}

/* Changing one. */

/** A number that is worth asking about, to begin with. */
function begins(r: Reading): Reading | number {
  const kind = kindOf(r);
  if (isStudy(r)) return kind === 'level' ? { fact: 'price' } : studyOf(r.study)!.guides?.at(-1) ?? 0;
  return ({ level: { study: 'SMA', line: 0, every: '1d' }, money: 0, percent: 1, plain: 0, times: 1.5, shares: 0, crore: 500, count: 0, days: 8 } as const)[kind];
}
/** A condition that somebody begins with. */
export const FIRST: Condition = { left: { fact: 'change' }, is: 'above', right: 1 };
/** The condition with another reading on its left. What was on its right stays for as long as it still makes sense there. */
export function turned(c: Condition, left: Reading): Condition {
  const stays = typeof c.right === 'number' ? kindOf(c.left) === kindOf(left) && (!isStudy(left) || (isStudy(c.left) && c.left.study === left.study)) : faces(left, c.right) && JSON.stringify(left) !== JSON.stringify(c.right);
  return sound({ ...c, left, right: stays ? c.right : begins(left) });
}
/** The condition with something else on its right. A study there is read on the same bars. */
export const against = (c: Condition, right: Reading | number): Condition => sound({ ...c, right: isStudy(right) && isStudy(c.left) ? { ...right, every: c.left.every } : right });
/** A crossing that cannot be told any more becomes the plain side of it. */
const sound = (c: Condition): Condition => (c.is.startsWith('crossed') && !canCross(c) ? { ...c, is: c.is.endsWith('above') ? 'above' : 'below' } : c);
/** The same reading with other bars or other inputs. A study on the other side of it that was on the same bars follows. */
export function restudied(c: Condition, side: 'left' | 'right', to: StudyReading): Condition {
  const was = c[side], other = side === 'left' ? 'right' : 'left', beside = c[other];
  return sound({ ...c, [side]: to, ...(isStudy(was) && isStudy(beside) && was.every === beside.every && to.every !== was.every ? { [other]: { ...beside, every: to.every } } : {}) });
}
/** What a reading may be set against besides a number. */
export function rivals(left: Reading): Reading[] {
  const every = isStudy(left) ? left.every : '1d', on = CHOOSABLE.map((c): StudyReading => ({ study: c.study.key, line: c.line, every }));
  if (kindOf(left) === 'level') return [...(isStudy(left) ? [{ fact: 'price' } as const] : []), ...on.filter((r) => kindOf(r) === 'level' && !(isStudy(left) && !studyOf(left.study)!.inputs.length && r.study === left.study && r.line === left.line))];
  return isStudy(left) ? on.filter((r) => r.study === left.study && (r.line !== left.line || studyOf(r.study)!.inputs.length > 0)) : [];
}

/* The scans the desk comes with. */

const fact = (f: Fact): Reading => ({ fact: f }), on = (study: string, every: Every, line = 0, ...inputs: number[]): StudyReading => ({ study, line, every, ...(inputs.length ? { with: inputs } : {}) });
const is = (left: Reading, way: Is, right: Reading | number): Condition => ({ left, is: way, right });
export interface Ready extends Scan { /** What it looks for, in a plain sentence. */ about: string }
export const SCANS: readonly Ready[] = [
  { name: 'Breaking out', about: 'Above every price of the last twenty sessions, on more trade than usual', all: [is(fact('top'), 'above', 0), is(fact('busy'), 'above', 1.1)] },
  { name: 'Breaking down', about: 'Below every price of the last twenty sessions, on more trade than usual', all: [is(fact('foot'), 'below', 0), is(fact('busy'), 'above', 1.1)] },
  { name: 'Gap up that holds', about: 'Opened well above yesterday’s close, and has gone on from there', all: [is(fact('gap'), 'above', 0.5), is(fact('since'), 'above', 0)] },
  { name: 'Gap down that holds', about: 'Opened well below yesterday’s close, and has gone on from there', all: [is(fact('gap'), 'below', -0.5), is(fact('since'), 'below', 0)] },
  { name: 'Gap given back', about: 'Opened above yesterday’s close, and is now below it', all: [is(fact('gap'), 'above', 0.5), is(fact('change'), 'below', 0)] },
  { name: 'Ahead of the market', about: 'Beats the index today, and stands above the average price paid for it', all: [is(fact('ahead'), 'above', 1), is(fact('average'), 'above', 0)] },
  { name: 'Busy, going nowhere', about: 'Far more trade than usual, and hardly a move. Somebody is taking all that is offered', all: [is(fact('busy'), 'above', 1.5), is(fact('change'), 'above', -0.5), is(fact('change'), 'below', 0.5)] },
  { name: 'Strong rise', about: 'A clear trend up by its daily bars', all: [is(on('ADX', '1d'), 'above', 25), is(on('ADX', '1d', 1), 'above', on('ADX', '1d', 2)), is(fact('price'), 'above', on('SMA', '1d'))] },
  { name: 'Strong fall', about: 'A clear trend down by its daily bars', all: [is(on('ADX', '1d'), 'above', 25), is(on('ADX', '1d', 1), 'below', on('ADX', '1d', 2)), is(fact('price'), 'below', on('SMA', '1d'))] },
  { name: 'Stretched up', about: 'Has gone up so much, so steadily, that a rest would be no surprise', all: [is(on('RSI', '1d'), 'above', 70)] },
  { name: 'Stretched down', about: 'Has gone down so much, so steadily, that a bounce would be no surprise', all: [is(on('RSI', '1d'), 'below', 30)] },
  { name: 'Resting in a rise', about: 'Still above its long average, after a few weak days', all: [is(fact('price'), 'above', on('SMA', '1d')), is(on('RSI', '1d', 0, 5), 'below', 40)] },
  { name: 'Squeezed', about: 'Its daily bands are narrow. A move often follows, and nobody knows which way', all: [is(on('BBW', '1d'), 'below', 5)] },
  { name: 'Average crossed up', about: 'The faster average has just gone above the slower one', all: [is(on('EMA', '15m', 0, 20), 'crossed above', on('EMA', '15m', 0, 50))] },
  { name: 'In the news', about: 'The wire has written of it today', all: [is(fact('lines'), 'above', 0)] },
  { name: 'Results are close', about: 'Tells its results within a week', all: [is(fact('results'), 'below', 8)] },
];

/* A scan as it is kept. */

/** Which scan a pane is on. It is kept as one word, and the visitor's own begin with a plus. */
export type ScanAt = { of: 'ready' | 'mine'; name: string };
export const scanAt = (kept: string | undefined): ScanAt => (kept?.startsWith('+') ? { of: 'mine', name: kept.slice(1) } : { of: 'ready', name: SCANS.find((s) => s.name === kept)?.name ?? SCANS[0]!.name });
export const keepScan = ({ of, name }: ScanAt): string => `${of === 'mine' ? '+' : ''}${name}`;
export const scanOn = (at: ScanAt, mine: readonly Scan[]): Scan | undefined => (at.of === 'mine' ? mine : SCANS).find((s) => s.name === at.name);
/** What a scan that is changed or begun is called: its own name, or the next one that is free. */
export function freeName(name: string, mine: readonly Scan[]): string { const taken = new Set([...SCANS, ...mine].map((s) => s.name)); for (let n = 1; ; n++) { const next = n === 1 ? name : `${name} ${n}`; if (!taken.has(next)) return next; } }

type Loose = Record<string, unknown>;
const thing = (x: unknown): Loose => (typeof x === 'object' && x !== null && !Array.isArray(x) ? x as Loose : {}), list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []), number = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e12 ? x : undefined);
export function readReading(x: unknown): Reading | undefined {
  const { fact: f, study, line, every, with: given } = thing(x), known = FACT_KEYS.find((k) => k === f), on = CHOOSABLE.find((c) => c.study.key === study && c.line === line), bars = EVERY.find((e) => e === every);
  if (known) return { fact: known };
  if (!on || !bars) return undefined;
  const inputs = list(given).slice(0, on.study.inputs.length).flatMap((n) => number(n) ?? []);
  return { study: on.study.key, line: on.line, every: bars, ...(inputs.length ? { with: new Running(on.study, inputs).inputs } : {}) };
}
export function readCondition(x: unknown): Condition | undefined {
  const o = thing(x), left = readReading(o['left']), way = IS.find((i) => i === o['is']), right = number(o['right']) ?? readReading(o['right']);
  if (!left || !way || right === undefined || (typeof right === 'object' && !faces(left, right)) || (way.startsWith('crossed') && !canCross({ left, right }))) return undefined;
  return { left, is: way, right };
}
export function readScans(x: unknown): Scan[] {
  const out: Scan[] = [];
  for (const s of list(x).slice(0, MOST.scans)) { const o = thing(s), name = typeof o['name'] === 'string' ? listName(o['name']) : undefined; if (name && !out.some((y) => y.name === name)) out.push({ name, all: list(o['all']).slice(0, MOST.conditions).flatMap((c) => readCondition(c) ?? []) }); }
  return out;
}
