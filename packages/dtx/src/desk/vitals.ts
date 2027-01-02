/**
 * Six readings that say how a name is behaving now, each against its own past. Everything is counted up to the last whole minute,
 * and an earlier day is counted up to that same minute, so like is held against like. None of it needs a model.
 */
import type { Candle, Paise, Time } from '../contract/feed.ts';
import { caseOf, wayOf, type Pressure } from './pressure.ts';

const DAY = 86_400, MINUTE = 60, OPENS = 9.25 * 3600;
/** A rate or an average from fewer cases than this is not worth reading. */
export const FEW = 30;
/** Days whose mean is a usual one, sessions a reading is ranked against, and minutes that Cost and State look back on. */
const USUAL = 60, SESSIONS = 30, HALF = 30;
/** Minutes that State needs from the open, and minutes a new state has to last before the old one is given up. */
const LEAST = 15, HOLD = 5;
/** A trend goes a third of its way in one direction. Prices that wander at random go about a sixth. */
const STRAIGHT = 1 / 3;
/** The range of the last half hour that is volatile, against what is usual at this time, and the range too small to call a trend. */
const WILD = 1.4, STILL = 0.6;

export const SIGNS = ['Move', 'Range used', 'Activity', 'Cost', 'Pressure', 'State'] as const;
export interface Sign {
  name: string;
  /** As few words as will do, and the same said in full. */
  brief: string; says: string;
  /** When it began, for a sign that knows. */
  since?: string;
  /** The numbers it comes from. */
  why: string;
  way: -1 | 0 | 1;
  /** The share of earlier days that had less of it by this time, when enough of them are known. */
  rank?: number;
  /** What more of it is called, as in "Busier than on 83% of 30 days". */
  more: string;
  /** Earlier days it was ranked against. */
  cases: number;
  /** Where it stands among others that are not the same minute of earlier days, or why it is never ranked. */
  ranked?: string;
}
export interface Vitals { /** Seconds after midnight that everything is counted to. */ by: number; signs: Sign[] }
/** Writes rupees, and a large count in few figures. */
export interface Writes { rupees(n: number): string; brief(n: number): string }

/** One day up to a minute. Money is in paise, and every distance is a share of the close before. */
interface Part { moved: number; range: number; volume: number; /** Paise that traded for each tick the price went, over the last half hour. */ perTick: number; /** Of all the ground it covered in that time, the share that led somewhere, and its range. */ straight: number; span: number }
const timeIn = (b: Candle): number => b.time % DAY, mean = (all: readonly number[]): number => all.reduce((a, n) => a + n, 0) / all.length, known = (n: number | undefined): n is number => n !== undefined && Number.isFinite(n);

/** How many of a day's bars had ended by a minute. */
function ended(bars: readonly Candle[], by: number): number { let lo = 0, hi = bars.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (timeIn(bars[mid]!) + MINUTE <= by) lo = mid + 1; else hi = mid; } return lo; }
/** The last half hour of a day up to a minute: how straight it went and which way, and how far apart its ends are. */
function half(bars: readonly Candle[], by: number): Pick<Part, 'straight' | 'span'> & { net: number } {
  const end = ended(bars, by) - 1, last = bars[end]?.close ?? NaN;
  let high = -Infinity, low = Infinity, first = last, path = 0;
  for (let i = end; i >= 0 && timeIn(bars[i]!) >= by - HALF * MINUTE; i--) { const b = bars[i]!; high = Math.max(high, b.high); low = Math.min(low, b.low); path += Math.abs(b.close - first); first = b.close; }
  return { net: last - first, straight: path ? Math.abs(last - first) / path : 0, span: high - low };
}
function partOf(bars: readonly Candle[], by: number, before: Paise, tick: Paise): Part | undefined {
  const { straight, span } = half(bars, by);
  let high = -Infinity, low = Infinity, volume = 0, money = 0, ticks = 0, last = NaN;
  for (const b of bars.slice(0, ended(bars, by))) {
    high = Math.max(high, b.high); low = Math.min(low, b.low); volume += b.volume; last = b.close;
    if (timeIn(b) >= by - HALF * MINUTE) { money += b.volume * (b.high + b.low + b.close) / 3; ticks += (b.high - b.low) / tick; }
  }
  return last === last ? { moved: Math.abs(last / before - 1), range: (high - low) / before, volume, perTick: ticks ? money / ticks : NaN, straight, span: span / before } : undefined;
}

/** What a name has done before today. It is worked out once, and read again each minute. */
export class Past {
  readonly name: string;
  private readonly tick: Paise;
  private readonly sessions: { bars: Candle[]; before: Paise }[];
  private readonly move: number;
  private readonly range: number;
  private readonly days: number;
  /** The usual range of the last half hour at each minute of the day, in shares of the close before. */
  private readonly spans = new Map<number, number>();

  /** Bars of a day and bars of a minute, the oldest first. `today` is the start of the day that is on, and nothing from it is used. */
  constructor(name: string, days: readonly Candle[], minutes: readonly Candle[], today: Time, tick: Paise) {
    this.name = name;
    this.tick = tick;
    const past = days.filter((d) => d.time < today), usual = past.map((d, i) => ({ d, before: past[i - 1]?.close ?? NaN })).slice(1).slice(-USUAL);
    this.days = usual.length;
    this.move = mean(usual.map(({ d, before }) => Math.abs(d.close / before - 1)));
    this.range = mean(usual.map(({ d, before }) => (d.high - d.low) / before));
    const each = new Map<number, Candle[]>();
    for (const b of minutes) if (b.time < today) { const day = b.time - timeIn(b), mine = each.get(day); if (mine) mine.push(b); else each.set(day, [b]); }
    this.sessions = [...each].slice(-SESSIONS).map(([day, bars]) => ({ bars, before: past.findLast((d) => d.time < day)?.close ?? NaN })).filter((s) => known(s.before));
  }

  private usualSpan(by: number): number {
    let n = this.spans.get(by);
    if (n === undefined) { n = mean(this.sessions.map((s) => half(s.bars, by).span / s.before).filter(Number.isFinite)); this.spans.set(by, n); }
    return n;
  }

  /** Trending, ranging or volatile at each minute of today, and since when. A state that lasts under five minutes is passed over. */
  private state(bars: readonly Candle[], by: number, before: Paise): { is: 'up' | 'down' | 'volatile' | 'ranging'; since: number } | undefined {
    let now: { is: 'up' | 'down' | 'volatile' | 'ranging'; since: number } | undefined, next: typeof now;
    for (let t = OPENS + LEAST * MINUTE; t <= by; t += MINUTE) {
      const { net, straight, span } = half(bars, t), wide = span / before / this.usualSpan(t);
      if (!Number.isFinite(wide)) continue;
      const is = straight >= STRAIGHT && wide >= STILL ? (net > 0 ? 'up' : 'down') : wide >= WILD ? 'volatile' : 'ranging';
      if (is === now?.is) { next = undefined; continue; }
      if (is !== next?.is) next = { is, since: t };
      if (!now || t - next.since >= HOLD * MINUTE) { now = next; next = undefined; }
    }
    return now;
  }

  /**
   * `bars` are today's minutes. `ends` is when continuous trading does, after which nothing changes. Nothing is said before the first
   * whole minute. `usualBy` is what the whole desk counts as the usual trade by a time, where it is known, so that one name is never
   * 3.5 times as busy here and 3.8 times on the map.
   */
  read(bars: readonly Candle[], now: Time, ends: number, before: Paise, spread: Paise | undefined, { rupees, brief }: Writes, usualBy?: (time: Time) => number | undefined): Vitals | undefined {
    const by = Math.min(ends, Math.floor(now % DAY / MINUTE) * MINUTE), mine = partOf(bars, by, before, this.tick);
    if (!mine) return undefined;
    const then = this.sessions.flatMap((s) => { const p = partOf(s.bars, by, s.before, this.tick); return p ? [p] : []; }), at = clock(by), last = bars.findLast((b) => timeIn(b) + MINUTE <= by)!.close;
    /** Days that had as much are split evenly. */
    const ranked = (of: (p: Part) => number): Pick<Sign, 'rank' | 'cases'> => { const x = of(mine), all = then.map(of).filter(Number.isFinite), cases = all.length; return known(x) && cases >= FEW ? { rank: (all.filter((n) => n < x).length + all.filter((n) => n === x).length / 2) / cases, cases } : { cases }; };
    const few = (n: number) => `Only ${n} earlier day${n === 1 ? ' is' : 's are'} known, and it takes ${FEW}.`, enough = this.days >= FEW, way = Math.sign(last - before) as -1 | 0 | 1;
    const percent = (n: number) => `${(n * 100).toFixed(2)}%`, unread = { brief: 'Too few days', says: 'Too few days to say', way: 0 as const };

    const moved = mine.moved / this.move, days = moved.toFixed(1), many = `${days} normal day${days === '1.0' ? '' : 's'}`, move = ranked((p) => p.moved);
    const used = `${Math.round(mine.range / this.range * 100)}%`, range = ranked((p) => p.range);
    const volume = ranked((p) => p.volume), usual = usualBy?.(now - now % DAY + by) ?? mean(then.map((p) => p.volume)), times = (mine.volume / usual).toFixed(1);
    const cost = ranked((p) => p.perTick), cheap = cost.rank === undefined ? undefined : cost.rank >= 0.7 ? 'Cheap' : cost.rank <= 0.3 ? 'Costly' : 'Usual', gap = spread ? `The best bid and offer are ₹${rupees(spread / 100)} apart, ${Math.round(spread / this.tick)} tick${Math.round(spread / this.tick) === 1 ? '' : 's'}. ` : '';
    const state = this.state(bars, by, before), going = state && ({ up: 'Trending up', down: 'Trending down', volatile: 'Volatile', ranging: 'Ranging' } as const)[state.is], straight = ranked((p) => p.straight), span = ranked((p) => p.span);
    return { by, signs: [
      { name: 'Move', more: 'Bigger', ...move, ...(enough ? { way, brief: way ? many : 'None', says: way ? `${many} ${way > 0 ? 'up' : 'down'}` : 'Level with yesterday', why: `It is ${percent(mine.moved)} ${way < 0 ? 'down' : 'up'}. A normal day moves it ${percent(this.move)}, over the last ${this.days}.` } : { ...unread, why: few(this.days) }) },
      { name: 'Range used', more: 'Wider', ...range, ...(enough ? { way: 0, brief: `${used} of usual`, says: `${used} of a usual day by ${at}`, why: `₹${rupees(mine.range * before / 100)} from low to high. A whole day usually takes ₹${rupees(this.range * before / 100)}, over the last ${this.days}.` } : { ...unread, why: few(this.days) }) },
      { name: 'Activity', more: 'Busier', ...volume, ...(volume.rank === undefined ? { ...unread, why: few(volume.cases) } : { way: 0, brief: `${times}× usual`, says: `${times} times usual`, why: `${brief(mine.volume)} shares by ${at}, where ${brief(usual)} is usual.` }) },
      { name: 'Cost', more: 'Cheaper', ...cost, ...(cheap === undefined ? { ...unread, ...(known(mine.perTick) ? { why: gap + few(cost.cases) } : { brief: 'Too quiet', says: 'Too quiet to say', why: `${gap}The price has not moved in the last half hour.` }) } : { way: 0, brief: cheap, says: cheap === 'Usual' ? 'About what it usually costs to trade' : `${cheap} to trade today`, why: `${gap}In the last half hour ₹${brief(mine.perTick / 100)} traded for each tick it moved.` }) },
      { name: 'Pressure', more: 'Stronger', cases: 0, ranked: 'Not ranked. The history does not say who arrived for each trade.', ...pushed(undefined) },
      { name: 'State', ...(state?.is === 'volatile' ? { more: 'Wider', ...span } : { more: 'Straighter', ...straight }), ...(state && going ? { way: state.is === 'up' ? 1 : state.is === 'down' ? -1 : 0, brief: going, since: clock(state.since), says: `${going} since ${clock(state.since)}`, why: `Of the ground it covered in the last half hour, ${Math.round(mine.straight * 100)}% led somewhere, and a third makes a trend. Its range is ${(mine.span / this.usualSpan(by)).toFixed(1)} times what is usual now, and ${WILD} is volatile.` } : { way: 0, brief: 'Too early', says: 'Too early to say', why: `It takes ${LEAST} minutes from the open.` }) },
    ] };
  }
}

/** The same signs with the pressure as it is now, which changes far more often than the rest. */
export const pressed = (v: Vitals, p: Pressure | undefined): Vitals => ({ ...v, signs: v.signs.map((s) => (s.name === 'Pressure' ? { ...s, ...pushed(p) } : s)) });
/** The net of the three pressure bars over the last minute, and whether the trades are behind it. */
function pushed(p: Pressure | undefined): Pick<Sign, 'brief' | 'says' | 'why' | 'way'> {
  if (!p) return { brief: '…', says: 'Reading the book', why: '', way: 0 };
  if (!p.enough) return { brief: 'Too quiet', says: 'Too quiet to say', why: 'No trades in the last minute.', way: 0 };
  const net = wayOf((p.waiting[1] + p.changing[1] + p.done[1]) / 3), done = wayOf(p.done[1]);
  return { way: net, brief: net ? `Leaning ${net > 0 ? 'up' : 'down'}` : 'Even', says: net ? `Leaning ${net > 0 ? 'up' : 'down'}, ${done === net ? 'and trades agree' : done ? 'but trades go the other way' : 'and trades are even'}` : 'Even', why: caseOf(p, 1) };
}

const clock = (t: number): string => `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`;
/** Where a sign stands among the days before, in a sentence. */
export function rankOf({ ranked, rank, more, cases }: Sign, by: number): string {
  if (ranked !== undefined) return ranked;
  if (rank === undefined) return `Not ranked. ${cases ? `Only ${cases}` : 'No'} earlier day${cases === 1 ? '' : 's'} to hold it against, and it takes ${FEW}.`;
  return `${placeOf(more, rank, cases)} at ${clock(by)}.`;
}
/** "Wider than on 83% of the last 30 days". */
export function placeOf(more: string, rank: number, cases: number): string {
  const share = Math.round(rank * 100);
  return `${more} than ${share >= 100 ? `on every one of the last ${cases} days` : share <= 0 ? `on none of the last ${cases} days` : `on ${share}% of the last ${cases} days`}`;
}
/** The share of earlier readings that a reading is above. Those that are as much are split evenly, and too few say nothing. */
export function rankAmong(x: number, all: readonly number[]): Pick<Sign, 'rank' | 'cases'> {
  const cases = all.length;
  return known(x) && cases >= FEW ? { rank: (all.filter((n) => n < x).length + all.filter((n) => n === x).length / 2) / cases, cases } : { cases };
}
export { clock as clockOf };
