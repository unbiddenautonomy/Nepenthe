import { CALENDAR_BEGINS, dayNumber, isTradingDay, onOrBefore, tradingDay, type Day } from '../calendar.ts';
import { exp, ln } from '../maths.ts';
import { News, type Hearer } from '../news/news.ts';
import type { Shock } from '../news/shock.ts';
import { stream } from '../random.ts';
import { COMPANIES, LEVELS_ON } from '../rulebook.ts';
import type { Tick } from '../units.ts';
import { INDUSTRIES, LOADS } from './loads.ts';
import { WORLD } from './settings.ts';

/** News reaching a company: how far it moves worth, and what it does to belief. */
export interface Heard { readonly tick: Tick; readonly company: number; /** A logarithm. */ readonly truth: number; readonly shock: Shock }

/** One session as the world settled it, before anyone trades. The three moves run from the open to the close, in usual days of each. */
export interface Session {
  readonly date: Day;
  /** How rough the day is, against a usual one of 1. */
  readonly storm: number;
  readonly market: number;
  readonly industries: readonly number[];
  readonly own: readonly number[];
  /** Each company's trade, against its usual day. */
  readonly busy: readonly number[];
  /** Worth at the open and at the close, as logarithms from where the world began. */
  readonly opens: readonly number[];
  readonly closes: readonly number[];
  readonly news: readonly Heard[];
}

const NIGHT = Math.sqrt(WORLD.overnight), DAY = Math.sqrt(1 - WORLD.overnight), HALF_NORMAL = Math.sqrt(2 / Math.PI);
/** How far the roughness of days spreads, as the variance of its logarithm. */
const SPREAD = (() => { const { lasts, surprise, fall } = WORLD.storm; return (surprise * surprise * (1 - 2 / Math.PI) + fall * fall) / (1 - lasts * lasts); })();
/** Forty years of sessions. Dates arrive from links, and one far away would keep a browser busy for a long time. */
const MOST = 10_000;

/** The sessions of the calendar in order, listed as far as anyone has asked. Every world shares them. */
const dates: Day[] = [isTradingDay(CALENDAR_BEGINS) ? CALENDAR_BEGINS : tradingDay(CALENDAR_BEGINS, 1)];
const LEVELS_AT = onOrBefore(LEVELS_ON);

/** Keeps what the day's news does to each company, without anyone trading on it. */
class Listener implements Hearer {
  private readonly into: Heard[];
  private readonly company: number;
  constructor(into: Heard[], company: number) { this.into = into; this.company = company; }
  expect(): void { /* Whoever knows early trades, and does not move worth. */ }
  forget(): void { /* The world leaves nothing out. */ }
  hear(shock: Shock, truth: number, tick: Tick): void { this.into.push({ tick, company: this.company, truth, shock }); }
}

/** What the ordinary wire of a day does to all fifty companies on a day of usual roughness. */
function newsOf(seed: string, date: Day): Heard[] {
  const into: Heard[] = [], news = new News({ date, wire: 'normal' }, `${seed} ${date}`, COMPANIES, COMPANIES.map((_, i) => new Listener(into, i)));
  for (let tick = news.due(); tick < Infinity; tick = news.due()) news.act(tick);
  return into;
}

/**
 * One world: what every company is worth on every date, before anyone trades. Each day is drawn from the seed and its own
 * date, so the past, today and tomorrow come from one path. It is worked out a day at a time from where the calendar
 * begins, and then moved so that every company passes through its known level on the day the levels are from.
 */
export class World {
  readonly seed: string;
  private readonly sessions: Session[] = [];
  /** The roughness of the next day, as a logarithm around its middle. */
  private rough = 0;
  private readonly from: readonly number[];

  constructor(seed: string) {
    this.seed = seed;
    const { closes } = this.session(this.placeOf(LEVELS_AT));
    this.from = COMPANIES.map((c, i) => ln(c.level) - closes[i]!);
  }

  /** Whether the calendar goes back to a day. */
  reaches(date: Day): boolean { return date >= dates[0]!; }

  /** A session's place in the calendar. */
  placeOf(date: Day): number {
    dayNumber(date);
    if (date < dates[0]! || !isTradingDay(date)) throw new RangeError(`The exchange holds no session on ${date}`);
    while (dates[dates.length - 1]! < date) this.later();
    let lo = 0, hi = dates.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (dates[mid]! < date) lo = mid + 1; else hi = mid; }
    return lo;
  }

  session(place: number): Session {
    while (dates.length <= place) this.later();
    while (this.sessions.length <= place) this.sessions.push(this.next());
    return this.sessions[place]!;
  }

  private later(): void {
    if (dates.length >= MOST) throw new RangeError(`The calendar stops at ${dates[dates.length - 1]!}`);
    dates.push(tradingDay(dates[dates.length - 1]!, 1));
  }

  /** What a company is worth when a session opens or closes, in paise. */
  worth(company: number, place: number, when: 'opens' | 'closes'): number { return exp(this.from[company]! + this.session(place)[when][company]!); }

  private next(): Session {
    const before = this.sessions[this.sessions.length - 1], date = dates[this.sessions.length]!, seed = `${this.seed} ${date}`, { storm: s, busy } = WORLD;
    const storm = Math.max(s.limits[0]!, Math.min(s.limits[1]!, exp(this.rough - SPREAD)));
    const market = stream(seed, 'market'), shared = stream(seed, 'industries'), own = stream(seed, 'companies');
    const night = { market: market.normal() * NIGHT, industries: INDUSTRIES.map(() => shared.normal() * NIGHT), own: COMPANIES.map(() => own.normal() * NIGHT) };
    const day = { market: market.normal() * DAY, industries: INDUSTRIES.map(() => shared.normal() * DAY), own: COMPANIES.map(() => own.normal() * DAY) };
    const moves = (of: typeof day) => LOADS.map((l, i) => storm * (l.market * of.market + l.shared * of.industries[l.industry]! + l.own * of.own[i]!));
    const news = newsOf(this.seed, date), byNight = moves(night), byDay = moves(day);
    const opens = byNight.map((m, i) => (before?.closes[i] ?? 0) + m), closes = opens.map((o, i) => o + byDay[i]!);
    for (const n of news) closes[n.company]! += storm * n.truth;
    const z = night.market + day.market;
    this.rough = s.lasts * this.rough + s.surprise * (Math.abs(z) - HALF_NORMAL) - s.fall * z;
    return {
      date, storm, market: storm * day.market, industries: day.industries.map((x) => storm * x), own: day.own.map((x) => storm * x),
      busy: COMPANIES.map(() => storm * exp(busy * own.normal() - busy * busy / 2)), opens, closes, news,
    };
  }
}

const known = new Map<string, World>();
/** The world of a seed. The last few asked for are kept, because working one out takes a moment. */
export function worldOf(seed: string): World {
  const world = known.get(seed) ?? new World(seed);
  known.delete(seed);
  known.set(seed, world);
  if (known.size > 3) known.delete(known.keys().next().value!);
  return world;
}
