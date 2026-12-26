import type { Paise, Time } from '../contract/feed.ts';
import { studyOf } from '../study/studies.ts';

/** How candles can be drawn. Every one of them keeps the same bars underneath. */
export const TYPES = ['Candles', 'Hollow candles', 'Heikin-Ashi', 'Bars', 'Line', 'Area', 'Baseline'] as const;
export type ChartType = (typeof TYPES)[number];

/** One study on a chart. Its inputs are kept only when they are not the usual ones. */
export interface StudyAt { of: string; with?: readonly number[] }
export interface Lens { name: string; /** The question it answers. */ asks: string; studies: readonly StudyAt[] }
/** A lens is one question and a few studies that answer it. It is a set to start from: what is put on a chart under a lens stays with that lens on that chart. */
export const LENSES: readonly Lens[] = [
  { name: 'Price', asks: 'What is the price doing, with nothing in the way?', studies: [{ of: 'VOL' }] },
  { name: 'Trend', asks: 'Which way is it going, and how strongly?', studies: [{ of: 'VOL' }, { of: 'EMA' }, { of: 'EMA', with: [50] }, { of: 'ADX' }] },
  { name: 'Momentum', asks: 'Is the move speeding up or tiring?', studies: [{ of: 'VOL' }, { of: 'RSI' }, { of: 'MACD' }] },
  { name: 'Volatility', asks: 'How far is a normal move right now?', studies: [{ of: 'VOL' }, { of: 'BB' }, { of: 'ATR' }] },
  { name: 'Participation', asks: 'How much volume is behind it, and at which prices?', studies: [{ of: 'VOL' }, { of: 'VWAP' }, { of: 'RVOL' }] },
  { name: 'Pressure', asks: 'Who is pushing now?', studies: [{ of: 'VOL' }, { of: 'DELTA' }, { of: 'CVD' }] },
];
/** The questions that wait for a part of the desk that is not built. */
export const LATER_LENSES: readonly { name: string; asks: string; waits: string }[] = [
  { name: 'Positioning', asks: 'What are futures and options traders set up for?', waits: 'Comes with the options desk' },
  { name: 'Relative strength', asks: 'Is it leading or lagging its sector and the index?', waits: 'Comes with the living market' },
  { name: 'News', asks: 'What is known, and has the price taken it in?', waits: 'Comes with the living market' },
];
/** Four stand on a phone, and the rest are behind More. */
export const AT_HAND = ['Price', 'Trend', 'Momentum', 'Pressure'];
/** A visitor's own set, under a name of its own. */
export interface MyLens { name: string; studies: StudyAt[] }
export const lensNames = (mine: readonly MyLens[]): string[] => [...LENSES, ...mine].map((l) => l.name);
export const studiesOf = (name: string, mine: readonly MyLens[]): readonly StudyAt[] => (LENSES.find((l) => l.name === name) ?? mine.find((l) => l.name === name) ?? LENSES[0]!).studies;
/** The next lens along, round and round. */
export function lensBeside(name: string, mine: readonly MyLens[], step: 1 | -1): string { const all = lensNames(mine), at = Math.max(0, all.indexOf(name)); return all[(at + step + all.length) % all.length]!; }

export const TOOLS = ['trend', 'level', 'channel', 'fib', 'box', 'measure', 'plan', 'note'] as const;
export type Tool = (typeof TOOLS)[number];
export interface Anchor { time: Time; /** In paise, and between ticks when a hand put it there. */ price: Paise }
/** A drawing is kept in moments and prices, so it stands still when the interval changes. */
export interface Drawing { id: string; of: Tool; at: readonly Anchor[]; words?: string; locked?: boolean }
/** The places a hand puts down for each, and what each is called. */
export const TOOL: Record<Tool, { name: string; points: 1 | 2 | 3; hint: string }> = {
  trend: { name: 'Trend line', points: 2, hint: 'Press at one end and draw to the other' }, level: { name: 'Horizontal line', points: 1, hint: 'Press at a price' },
  channel: { name: 'Channel', points: 3, hint: 'Draw one side, then press where the other goes' }, fib: { name: 'Fibonacci', points: 2, hint: 'Draw from where the move began to where it ended' },
  box: { name: 'Rectangle', points: 2, hint: 'Draw from corner to corner' }, measure: { name: 'Measure', points: 2, hint: 'Draw between two places to see how far apart they are' },
  plan: { name: 'Plan a trade', points: 2, hint: 'Press where you would enter and draw to where you would stop' }, note: { name: 'Note', points: 1, hint: 'Press where it belongs, then type' },
};
/** Helpers that stay on until they are switched off. */
export const AIDS = ['magnet', 'hidden', 'locked'] as const;
export type Aid = (typeof AIDS)[number];

/** A plan is an entry, a stop and a target. The target begins twice as far as the stop, on the other side. */
export const planned = (entry: Anchor, stop: Anchor): readonly Anchor[] => [entry, stop, { time: stop.time, price: entry.price + 2 * (entry.price - stop.price) }];

const LIMITS = { studies: 12, drawings: 60, names: 60, lenses: 20, sets: 200 };
type Loose = Record<string, unknown>;
const thing = (x: unknown): Loose => (typeof x === 'object' && x !== null && !Array.isArray(x) ? x as Loose : {}), list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const number = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
export const lensName = (typed: string): string | undefined => typed.replaceAll(/[^\p{L}\p{M}\p{N} ,&'’().-]/gu, '').replaceAll(/\s+/g, ' ').trim().slice(0, 32).trim() || undefined;

/** What comes back from a device may be anything, so it is read piece by piece, and what does not fit is left out. */
export const readStudies = (x: unknown): StudyAt[] => list(x).slice(0, LIMITS.studies).flatMap((s): StudyAt[] => {
  const o = thing(s), study = typeof o['of'] === 'string' ? studyOf(o['of']) : undefined, given = list(o['with']).map(number);
  return study ? [{ of: study.key, ...(given.length && given.length <= study.inputs.length && given.every((n) => n !== undefined) ? { with: given as number[] } : {}) }] : [];
});
export const readSets = (x: unknown): Record<string, StudyAt[]> => Object.fromEntries(Object.entries(thing(x)).filter(([k]) => /^[a-z0-9-]{1,40}\/.{1,32}$/u.test(k)).slice(-LIMITS.sets).map(([k, s]) => [k, readStudies(s)]));
export const readLenses = (x: unknown): MyLens[] => list(x).slice(0, LIMITS.lenses).flatMap((l) => { const o = thing(l), name = typeof o['name'] === 'string' ? lensName(o['name']) : undefined; return name && !LENSES.some((known) => known.name === name) ? [{ name, studies: readStudies(o['studies']) }] : []; });
export const readDrawings = (x: unknown): Record<string, Drawing[]> => Object.fromEntries(Object.entries(thing(x)).filter(([id]) => /^[A-Z0-9][A-Z0-9&-]{0,23}$/.test(id)).slice(0, LIMITS.names).flatMap(([id, all]) => {
  const mine = list(all).slice(-LIMITS.drawings).flatMap((d): Drawing[] => {
    const o = thing(d), of = TOOLS.find((t) => t === o['of']), at = list(o['at']).map((a) => ({ time: number(thing(a)['time']), price: number(thing(a)['price']) })), words = o['words'];
    if (!of || typeof o['id'] !== 'string' || !/^[a-z0-9-]{1,40}$/.test(o['id']) || at.length !== (of === 'plan' ? 3 : TOOL[of].points) || at.some((a) => a.time === undefined || a.price === undefined)) return [];
    return [{ id: o['id'], of, at: at as Anchor[], ...(typeof words === 'string' ? { words: words.slice(0, 200) } : {}), ...(o['locked'] === true ? { locked: true } : {}) }];
  });
  return mine.length ? [[id, mine]] : [];
}));
