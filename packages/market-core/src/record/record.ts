import { MINUTE, MINUTES, type Bar } from '../bars.ts';
import { dayNumber, dayOf, tradingDay, type Day } from '../calendar.ts';
import type { Block, Evening } from '../public.ts';
import { FIRST_INDEX, gaugeBar, INDEX_TICK, SERIES, VIX_AT } from '../indices.ts';
import { COMPANIES, HOURS } from '../rulebook.ts';
import type { Paise } from '../units.ts';
import { Reader, Sizes, Writer } from './bits.ts';
import { COUNTED } from './busy.ts';

/**
 * The record of a world: each day as it ran with no visitor in it, worked out once and sent along with the page. Yesterday on a chart
 * is then yesterday as it traded, and every day opens from where the one before it really closed.
 *
 * One file holds all days of all companies, and is read before a day opens. The minutes are many, so they come in files of their own,
 * each with so many sessions of one company.
 */
/** Which layout each of the two kinds of file has. */
const FORM = { days: 2, minutes: 1 } as const;
/** Sessions in one file of minutes. */
export const SESSIONS = 30;
/** A share of a day's trade is written in so many parts. */
const PARTS = 10_000;
/** And an average spread in so many parts of a paisa. */
const PARTED = 10;
/** The market's readings are kept to a hundredth. */
const FINE = 100;

/** One session of one company, by the minute. */
export interface Minutes { readonly date: Day; readonly tick: Paise; readonly bars: readonly Bar[] }
/** The whole market at the end of one half hour, with its books through that half hour against what is usual of them, where 1 is usual. */
export interface Mark { readonly up: number; readonly above: number; readonly apart: number; readonly together: number; readonly spread: number; readonly depth: number }
/** One session, and what was published when it was over. `ticks` are the companies', `bars` those of each of the `SERIES`, and `marks` the market's at the end of each half hour. */
export interface Kept { readonly date: Day; readonly hash: string; readonly ticks: readonly Paise[]; readonly bars: readonly Bar[]; readonly evening: Evening; readonly marks: readonly Mark[] }
/** What a book usually looks like in one half hour of the day: paise between the best prices, and shares in the five best on both sides. */
export interface Usual { readonly spread: number; readonly depth: number }
/** Half hours in a session. */
export const HALVES = Math.ceil(MINUTES / 30);
/** The steps that a series' prices are written in. */
const tickOf = (series: number, ticks: readonly Paise[]): Paise => ticks[series] ?? (series === VIX_AT ? 1 : INDEX_TICK);

/** Writes bars in steps of the price, each from where the last one closed. */
class Bars {
  private readonly gap = new Sizes();
  private readonly body = new Sizes();
  private readonly over = new Sizes();
  private readonly under = new Sizes();
  private readonly volume = new Sizes();
  private readonly step = new Sizes();
  private last: Paise;
  constructor(last: Paise) { this.last = last; }

  writeTick(to: Writer, tick: Paise): void { to.put(tick, this.step); }
  readTick(from: Reader): Paise { return from.take(this.step); }
  write(to: Writer, { open, high, low, close, volume }: Bar, tick: Paise): void {
    const top = Math.max(open, close), foot = Math.min(open, close);
    to.turn((open - this.near(tick)) / tick, this.gap);
    to.turn((close - open) / tick, this.body);
    to.put((high - top) / tick, this.over);
    to.put((foot - low) / tick, this.under);
    to.put(volume, this.volume);
    this.last = close;
  }
  read(from: Reader, tick: Paise, date: Day, starts: number): Bar {
    const open = this.near(tick) + from.turned(this.gap) * tick, close = open + from.turned(this.body) * tick, high = Math.max(open, close) + from.take(this.over) * tick, low = Math.min(open, close) - from.take(this.under) * tick;
    this.last = close;
    return { date, tick: starts, open, high, low, close, volume: from.take(this.volume) };
  }
  /** The last close on today's steps, which can be wider than yesterday's. */
  private near(tick: Paise): Paise { return Math.round(this.last / tick) * tick; }
}

const DAY_BITS = 24, COUNT = 12, RULE = 16, CODE = 16, SHARE = 14;
const starts = (to: Writer, kind: keyof typeof FORM, ruleset: number, first: Day, count: number): void => { to.bits(FORM[kind], BYTE); to.bits(ruleset, RULE); to.bits(dayNumber(first), DAY_BITS); to.bits(count, COUNT); };
const BYTE = 8;
function begins(from: Reader, kind: keyof typeof FORM): { ruleset: number; first: number; count: number } {
  if (from.bits(BYTE) !== FORM[kind]) throw new RangeError('This is not a record that this desk can read');
  return { ruleset: from.bits(RULE), first: from.bits(DAY_BITS), count: from.bits(COUNT) };
}

/** Writes some sessions of one company, the oldest first. */
export function packMinutes(ruleset: number, sessions: readonly Minutes[]): Uint8Array<ArrayBuffer> {
  const to = new Writer(), apart = new Sizes(), missing = new Sizes(), first = sessions[0]!, bars = new Bars(first.bars[0]!.open);
  starts(to, 'minutes', ruleset, first.date, sessions.length);
  to.long(first.bars[0]!.open);
  let day = dayNumber(first.date);
  for (const s of sessions) {
    to.put(dayNumber(s.date) - day, apart);
    day = dayNumber(s.date);
    bars.writeTick(to, s.tick);
    to.put(MINUTES - s.bars.length, missing);
    let next = HOURS.opens;
    for (const b of s.bars) {
      // A minute in which nobody traded has no bar, and only a day that has such a minute says where they are.
      if (s.bars.length < MINUTES) { to.put((b.tick - next) / MINUTE, missing); next = b.tick + MINUTE; }
      bars.write(to, b, s.tick);
    }
  }
  return to.done();
}
export function unpackMinutes(bytes: Uint8Array): { ruleset: number; sessions: Minutes[] } {
  const from = new Reader(bytes), { ruleset, first, count } = begins(from, 'minutes'), bars = new Bars(from.long()), apart = new Sizes(), missing = new Sizes();
  let day = first;
  return { ruleset, sessions: Array.from({ length: count }, (): Minutes => {
    day += from.take(apart);
    const date = dayOf(day), tick = bars.readTick(from), many = MINUTES - from.take(missing);
    let next = HOURS.opens;
    return { date, tick, bars: Array.from({ length: many }, () => { const at = next + (many < MINUTES ? from.take(missing) * MINUTE : 0); next = at + MINUTE; return bars.read(from, tick, date, at); }) };
  }) };
}

const MARKS: readonly (readonly [keyof Mark, number])[] = [['up', 1], ['above', 1], ['apart', FINE], ['together', FINE], ['spread', FINE], ['depth', FINE]];

/**
 * Writes every day of a record, the oldest first. `before` is what each of the series closed at the session before the first, `usual` what
 * each company's book looks like in each half hour, and `done` the share of its trade that is done by each of the minutes that are `COUNTED`.
 */
export function packDays(seed: string, ruleset: number, before: readonly Paise[], usual: readonly (readonly Usual[])[], done: readonly (readonly number[])[], days: readonly Kept[]): Uint8Array<ArrayBuffer> {
  const to = new Writer(), apart = new Sizes(), money = new Sizes(), taken = new Sizes(), blocks = new Sizes(), wide = new Sizes(), deep = new Sizes(), crowd = MARKS.map(() => new Sizes()), all = before.map((px) => new Bars(px));
  starts(to, 'days', ruleset, days[0]!.date, days.length);
  to.bits(seed.length, BYTE);
  for (let i = 0; i < seed.length; i++) to.bits(seed.charCodeAt(i), CODE);
  for (const px of before) to.long(px);
  for (const halves of usual) for (const { spread, depth } of halves) { to.put(Math.round(spread * PARTED), wide); to.put(Math.round(depth), deep); }
  for (const mine of done) for (const share of mine) to.bits(Math.round(share * PARTS), SHARE);
  let day = dayNumber(days[0]!.date);
  for (const { date, hash, ticks, bars, evening, marks } of days) {
    to.put(dayNumber(date) - day, apart);
    day = dayNumber(date);
    for (let i = 0; i < hash.length; i++) to.bits(Number.parseInt(hash[i]!, 16), 4);
    all.forEach((a, i) => { if (i < FIRST_INDEX) a.writeTick(to, ticks[i]!); a.write(to, bars[i]!, tickOf(i, ticks)); });
    for (const { bought, sold } of [evening.flows.foreign, evening.flows.domestic]) { to.put(bought, money); to.put(sold, money); }
    for (const { share } of evening.delivered) to.put(Math.round(share * PARTS), taken);
    to.put(evening.blocks.length, blocks);
    for (const { ticker, qty, px } of evening.blocks) { to.bits(COMPANIES.findIndex((c) => c.id === ticker), BYTE); to.long(qty); to.long(px); }
    for (const mark of marks) MARKS.forEach(([key, fine], i) => { to.turn(Math.round(mark[key] * fine), crowd[i]!); });
  }
  return to.done();
}

const HASH = 16;
/** Files of minutes that are kept read. One chart needs two. */
const OPENED = 4;
/** A record as the desk reads it. Its minutes are added as they arrive, and until then it has none. */
export class GhostRecord {
  readonly seed: string;
  readonly ruleset: number;
  /** Every session it holds, the oldest first. */
  readonly dates: readonly Day[];
  /** What each company's book usually looks like in each half hour, over all of its days. */
  readonly usual: readonly (readonly Usual[])[];
  /** The share of each company's trade that is done by each of the minutes that are `COUNTED`, over all of its days. */
  readonly done: readonly (readonly number[])[];
  private readonly before: readonly Paise[];
  private readonly days: readonly Kept[];
  private readonly places = new Map<Day, number>();
  /** Files of minutes as they came, and the few that were read last. */
  private readonly files = new Map<string, Uint8Array>();
  private readonly read = new Map<string, ReadonlyMap<Day, readonly Bar[]>>();

  constructor(bytes: Uint8Array) {
    const from = new Reader(bytes), { ruleset, first, count } = begins(from, 'days'), apart = new Sizes(), money = new Sizes(), taken = new Sizes(), blocks = new Sizes(), wide = new Sizes(), deep = new Sizes(), crowd = MARKS.map(() => new Sizes());
    this.ruleset = ruleset;
    this.seed = Array.from({ length: from.bits(BYTE) }, () => String.fromCharCode(from.bits(CODE))).join('');
    this.before = SERIES.map(() => from.long());
    this.usual = COMPANIES.map(() => Array.from({ length: HALVES }, (): Usual => ({ spread: from.take(wide) / PARTED, depth: from.take(deep) })));
    this.done = COMPANIES.map(() => COUNTED.map(() => from.bits(SHARE) / PARTS));
    const all = this.before.map((px) => new Bars(px));
    let day = first;
    this.days = Array.from({ length: count }, (): Kept => {
      day += from.take(apart);
      const date = dayOf(day), hash = Array.from({ length: HASH }, () => from.bits(4).toString(16)).join(''), ticks: Paise[] = [];
      const bars = all.map((a, i) => { if (i < FIRST_INDEX) ticks.push(a.readTick(from)); return a.read(from, tickOf(i, ticks), date, HOURS.opens); });
      const flow = () => { const bought = from.take(money); return { bought, sold: from.take(money) }; }, flows = { foreign: flow(), domestic: flow() };
      const delivered = COMPANIES.map(({ id }) => ({ ticker: id, share: from.take(taken) / PARTS }));
      const evening = { date, flows, delivered, blocks: Array.from({ length: from.take(blocks) }, (): Block => ({ ticker: COMPANIES[from.bits(BYTE)]!.id, qty: from.long(), px: from.long() })) };
      return { date, hash, ticks, bars, evening, marks: Array.from({ length: HALVES }, () => Object.fromEntries(MARKS.map(([key, fine], i) => [key, from.turned(crowd[i]!) / fine])) as unknown as Mark) };
    });
    this.dates = this.days.map((d) => d.date);
    this.dates.forEach((d, i) => this.places.set(d, i));
  }

  /** What each of the fifty closed at the session before a day, when the record knows it. */
  closes(before: Day): readonly Paise[] | undefined { return this.stood(before)?.slice(0, FIRST_INDEX); }
  /** The same for every one of the series. */
  private stood(before: Day): readonly Paise[] | undefined {
    const at = this.places.get(tradingDay(before, -1));
    return at !== undefined ? this.days[at]!.bars.map((b) => b.close) : before === this.dates[0] ? this.before : undefined;
  }

  day(date: Day, series: number): Bar | undefined { const at = this.places.get(date); return at === undefined ? undefined : { ...this.days[at]!.bars[series]! }; }
  evening(date: Day): Evening | undefined { const at = this.places.get(date); return at === undefined ? undefined : this.days[at]!.evening; }
  hash(date: Day): string | undefined { const at = this.places.get(date); return at === undefined ? undefined : this.days[at]!.hash; }
  /** The market's marks of the last so many sessions before a day, the oldest first. */
  marks(before: Day, sessions: number): (readonly Mark[])[] { return this.days.filter((d) => d.date < before).slice(-sessions).map((d) => d.marks); }
  /** The gauge has no file of its own, because its minutes follow from those of the first index. */
  minutes(date: Day, series: number): Bar[] | undefined {
    const at = this.places.get(date);
    if (at === undefined) return undefined;
    if (series === VIX_AT) { const stood = this.stood(date)!; return this.minutes(date, FIRST_INDEX)?.map((b) => gaugeBar(stood[VIX_AT]!, stood[FIRST_INDEX]!, b)); }
    return this.opened(nameOf(series, Math.floor(at / SESSIONS)))?.get(date)?.map((b) => ({ ...b }));
  }

  /** The files that hold so many sessions of a series before a day, and have not been added yet. */
  missing(series: number, before: Day, sessions: number): string[] {
    const end = this.dates.findLastIndex((d) => d < before), first = Math.max(0, end - sessions + 1), blocks = end < 0 ? 0 : Math.floor(end / SESSIONS) - Math.floor(first / SESSIONS) + 1;
    return Array.from({ length: blocks }, (_, i) => nameOf(series === VIX_AT ? FIRST_INDEX : series, Math.floor(first / SESSIONS) + i)).filter((name) => !this.files.has(name));
  }
  /** Adds a file of minutes. One from another ruleset is refused, because its days are not these. */
  add(name: string, bytes: Uint8Array): void {
    const { ruleset } = begins(new Reader(bytes), 'minutes');
    if (ruleset !== this.ruleset) throw new RangeError(`These minutes are of ruleset ${ruleset}, and the record is of ${this.ruleset}`);
    this.files.set(name, bytes);
  }

  private opened(name: string): ReadonlyMap<Day, readonly Bar[]> | undefined {
    const bytes = this.files.get(name), found = this.read.get(name) ?? (bytes && new Map(unpackMinutes(bytes).sessions.map((s) => [s.date, s.bars])));
    if (!found) return undefined;
    this.read.delete(name);
    this.read.set(name, found);
    if (this.read.size > OPENED) this.read.delete(this.read.keys().next().value!);
    return found;
  }
}
/** What a file of minutes is called: its place among the series, and which run of sessions it holds. */
export const nameOf = (series: number, block: number): string => `minutes/${String(series).padStart(2, '0')}-${String(block).padStart(2, '0')}`;
