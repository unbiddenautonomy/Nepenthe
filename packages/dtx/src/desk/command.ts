import type { OrderRequest, OrderType, Product, Side } from '../contract/broker.ts';
import { INTERVALS, type Instrument, type Interval, type Paise } from '../contract/feed.ts';
import { STUDIES } from '../study/studies.ts';
import { LENSES } from './charts.ts';
import { keepScan, SCANS } from './screen.ts';
import { FUNCTIONS, functionOf, type DeskFunction } from './functions.ts';

/**
 * The command line's grammar. It takes a name, a function, or a whole order, in any case and in most orders, and gives what
 * those words could mean, the likeliest first. It sends nothing: an order fills the ticket and waits.
 */
export type Draft = Pick<OrderRequest, 'instrument' | 'side' | 'type'> & Partial<Pick<OrderRequest, 'qty' | 'price' | 'trigger' | 'product' | 'validity' | 'exits'>> & { /** Rupees to risk, which the size is worked out from. */ risk?: Paise };
export type Hit =
  | { do: 'name'; id: string; interval?: Interval }
  | { do: 'function'; of: DeskFunction; id?: string; interval?: Interval }
  | { do: 'order'; order: Draft }
  | { do: 'space'; at: number }
  /** A study for the chart, with its inputs when they were typed. */
  | { do: 'study'; key: string; with?: number[] }
  | { do: 'lens'; name: string }
  /** An alert at a price, which is set at once and harms nobody. */
  | { do: 'alert'; id: string; px: Paise }
  /** A scan, as the one word that a pane keeps it by. */
  | { do: 'scan'; scan: string; name: string };
export interface Known { instruments: readonly Instrument[]; /** The name an order is for when it gives none. */ now?: string; spaces: readonly string[]; /** Lenses of the visitor's own. Without this, studies and lenses are not looked for. */ lenses?: readonly string[]; /** And their own scans. */ scans?: readonly string[] }

const SIDES: Record<string, Side> = { B: 'buy', BUY: 'buy', S: 'sell', SELL: 'sell' };
const PRODUCTS: Record<string, Product> = { INTRADAY: 'intraday', MIS: 'intraday', DELIVERY: 'delivery', CNC: 'delivery' };
const MARKET = new Set(['MKT', 'MARKET', 'M']), LIMIT = new Set(['@', 'AT', 'LMT', 'LIMIT', 'L']), STOP = new Set(['SL', 'SL-M', 'STOP', 'TRIGGER']), NOW = new Set(['IOC', 'NOW']), EXIT = new Set(['EXIT', 'OUT']), TARGET = new Set(['TGT', 'TARGET', 'TP']);
const PLAIN_INTERVALS: Record<string, Interval> = { D: '1d', DAY: '1d', DAILY: '1d', W: '1w', WEEK: '1w', WEEKLY: '1w', H: '1h', HOUR: '1h', HOURLY: '1h' };

/** The mark is shown and never typed, so it is taken off when it is pasted. */
export const wordsOf = (text: string): string[] => text.toUpperCase().replaceAll(/™|(?<=[A-Z])-TM\b/g, '').replaceAll('@', ' @ ').replaceAll(/(?<=\d),(?=\d)/g, '').trim().split(/\s+/).filter(Boolean);
const intervalOf = (word: string): Interval | undefined => PLAIN_INTERVALS[word] ?? INTERVALS.find((i) => i.toUpperCase() === word);
const paise = (word: string | undefined): number | undefined => (word && /^\d+(\.\d{1,2})?$/.test(word) ? Math.round(Number(word) * 100) : undefined);

/** Whether two words are one slip apart: a letter wrong, missing, extra or swapped with its neighbour. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0, x = a.length - 1, y = b.length - 1;
  while (i < a.length && a[i] === b[i]) i++;
  while (x >= i && y >= i && a[x] === b[y]) { x--; y--; }
  return Math.max(x, y) - i < 1 || (x === y && x - i === 1 && a[i] === b[x] && a[x] === b[i]);
}
/** What a word one letter away is worth. */
const SLIP = 60;
/** How well some words fit a thing: its code, then its name, then what else it is called. 0 is not at all. */
function fits(asked: string, code: string, name: string, others = ''): number {
  if (asked === code) return 100;
  const called = name.toUpperCase();
  if (asked === called) return 95;
  if (code.startsWith(asked)) return 80 - (code.length - asked.length) / 4;
  const parts = asked.split(' '), within = (text: string) => { const all = text.toUpperCase().split(/[\s,&]+/); return parts.every((p) => all.some((w) => w.startsWith(p))); };
  if (called.startsWith(asked)) return 75;
  if (within(called)) return 65;
  if (near(asked, code)) return SLIP;
  if (others && within(`${called} ${others}`)) return 45;
  return asked.length > 2 && code.includes(asked) ? 30 : 0;
}

const nameFor = (word: string, known: Known): Instrument | undefined => {
  const best = known.instruments.map((i) => [fits(word, i.id, i.name), i] as const).sort((a, b) => b[0] - a[0] || (b[1].weight ?? 0) - (a[1].weight ?? 0))[0];
  return best && best[0] >= 60 ? best[1] : undefined;
};

/** `B RELIANCE 100 @ 1298.50`, `S INFY 50 MKT`, `BUY 20 TITAN SL 3400 @ 3405 CNC`, `B ITC @ 280 EXIT 278 TGT 285 RISK 2000`. Nothing when it reads like something else. */
export function orderIn(words: readonly string[], known: Known): Draft | undefined {
  const side = SIDES[words[0] ?? ''];
  if (!side) return undefined;
  let id: string | undefined, qty: number | undefined, price: number | undefined, trigger: number | undefined, type: OrderType | undefined, product: Product | undefined, validity: OrderRequest['validity'] | undefined, expects: 'price' | 'trigger' | 'stop' | 'target' | 'risk' | undefined;
  const given: { stop?: Paise; target?: Paise; risk?: Paise } = {};
  for (const w of words.slice(1)) {
    const number = paise(w);
    if (expects && number !== undefined) { if (expects === 'price') price = number; else if (expects === 'trigger') trigger = number; else given[expects] = number; expects = undefined; }
    else if (MARKET.has(w)) type = 'market';
    else if (LIMIT.has(w)) expects = 'price';
    else if (STOP.has(w)) expects = 'trigger';
    else if (EXIT.has(w)) expects = 'stop';
    else if (TARGET.has(w)) expects = 'target';
    else if (w === 'RISK') expects = 'risk';
    else if (NOW.has(w)) validity = 'now';
    else if (PRODUCTS[w]) product = PRODUCTS[w];
    else if (number !== undefined) { if (qty === undefined && /^\d+$/.test(w)) qty = Number(w); else if (price === undefined) price = number; else return undefined; }
    else if (!id) { id = nameFor(w, known)?.id; if (!id) return undefined; } else return undefined;
  }
  id ??= known.now;
  if (!id) return undefined;
  type ??= trigger !== undefined ? (price !== undefined ? 'stop limit' : 'stop') : price !== undefined ? 'limit' : 'market';
  return { instrument: id, side, type, ...(qty ? { qty } : {}), ...(price !== undefined && type !== 'market' ? { price } : {}), ...(trigger !== undefined ? { trigger } : {}), ...(product ? { product } : {}), ...(validity ? { validity } : {}), ...(given.stop || given.target ? { exits: { ...(given.stop ? { stop: given.stop } : {}), ...(given.target ? { target: given.target } : {}) } } : {}), ...(given.risk ? { risk: given.risk } : {}) };
}

/** What some typed words could mean. An empty line gives nothing, and the desk shows its starts instead. */
export function hits(text: string, known: Known, most = 8): Hit[] {
  const words = wordsOf(text), asked = words.join(' ');
  if (!words.length) return [];
  const found: [number, Hit, slip?: boolean][] = [], order = orderIn(words, known);
  // A side with more behind it is an order. A side alone may also be the start of a name.
  if (order) found.push([words.length > 1 ? 200 : 90, { do: 'order', order }]);
  const last = words.at(-1)!, interval = words.length > 1 ? intervalOf(last) : undefined, rest = interval ? words.slice(0, -1) : words, whole = rest.join(' ');
  const extra = interval ? { interval } : {};
  // A name with a function on either side of it.
  if (rest.length > 1) for (const [code, others] of [[rest.at(-1)!, rest.slice(0, -1)], [rest[0]!, rest.slice(1)]] as const) {
    const of = functionOf(code), name = of && nameFor(others.join(' '), known);
    if (of && name && of.code !== 'B') { found.push([150, { do: 'function', of, id: name.id, ...extra }]); break; }
  }
  // `ALERT RELIANCE 1450`, and `ALERT 1450` for the name in hand.
  const px = words[0] === 'ALERT' ? paise(last) : undefined, on = px && (words.length > 2 ? nameFor(words.slice(1, -1).join(' '), known)?.id : known.now);
  if (px && on) found.push([180, { do: 'alert', id: on, px }]);
  for (const i of known.instruments) { const fit = fits(whole, i.id, i.name, i.industry); if (fit) found.push([fit + (i.weight ?? 0) / 100 + (i.kind === 'share' ? 1 : 0), { do: 'name', id: i.id, ...extra }, fit === SLIP]); }
  if (!interval) for (const of of FUNCTIONS) { const fit = fits(asked, of.code, of.name, of.words); if (fit) found.push([fit - (of.later ? 20 : 0), { do: 'function', of }, fit === SLIP]); }
  known.spaces.forEach((name, i) => { const fit = fits(asked, name.toUpperCase(), name); if (fit > 60) found.push([fit - 6, { do: 'space', at: i + 1 }]); });
  if (known.lenses) {
    // `EMA 50` and `MACD 5 35 5` carry their inputs with them.
    const given = words.slice(1).map(Number), typed = words.length > 1 && given.every((n) => Number.isFinite(n)), what = typed ? words[0]! : asked;
    for (const s of STUDIES) { const fit = fits(what, s.key, s.short, `${s.name} ${s.words ?? ''}`), own = typed ? given.slice(0, s.inputs.length) : []; if (fit && (!typed || (fit > 70 && own.length))) found.push([fit - 7, { do: 'study', key: s.key, ...(own.length ? { with: s.inputs.map((i, n) => Math.max(i.least, Math.min(i.most, own[n] ?? i.at))) } : {}) }, fit === SLIP]); }
    const asks = words[0] === 'LENS' && words.length > 1, after = asks ? words.slice(1).join(' ') : asked;
    for (const name of [...LENSES.map((l) => l.name), ...known.lenses]) { const fit = fits(after, name.toUpperCase(), name); if (fit > SLIP) found.push([asks ? 160 : fit - 5, { do: 'lens', name }]); }
  }
  if (known.scans) {
    const asks = (words[0] === 'SCAN' || words[0] === 'SCANS') && words.length > 1, after = asks ? words.slice(1).join(' ') : asked;
    for (const s of [...SCANS.map(({ name }) => ({ of: 'ready' as const, name })), ...known.scans.map((name) => ({ of: 'mine' as const, name }))]) { const fit = fits(after, s.name.toUpperCase(), s.name); if (fit > SLIP) found.push([asks ? 160 : fit - 8, { do: 'scan', scan: keepScan(s), name: s.name }]); }
  }
  // What was typed is taken as it stands when something starts with it, and as a slip only when nothing does.
  const meant = found.some(([fit, , slip]) => !slip && fit > 70);
  return found.filter(([, , slip]) => !(slip && meant)).sort((a, b) => b[0] - a[0]).slice(0, most).map(([, hit]) => hit);
}
