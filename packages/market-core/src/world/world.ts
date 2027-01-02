import { CALENDAR_BEGINS, dayNumber, fixturesOn, isTradingDay, onOrBefore, quarterBefore, tradingDay, type Day } from '../calendar.ts';
import { exp, ln } from '../maths.ts';
import { News, type Hearer } from '../news/news.ts';
import type { Shock } from '../news/shock.ts';
import type { Figure, Result } from '../public.ts';
import { stream } from '../random.ts';
import { COMPANIES, CUES, LEVELS_ON } from '../rulebook.ts';
import type { Tick, Ticker, Way } from '../units.ts';
import { CAUSE_SETTINGS, causeAt, drawCauses, MARKET_OWN } from './causes.ts';
import { eventsOf, PEERS, reportsOf, type Event, type Report } from './fixtures.ts';
import { Institutions } from './institutions.ts';
import { INDUSTRIES, LOADS, moveOf, roughnessOf, type Moves } from './loads.ts';
import { clearOf, wildEvent, wildOn, type Wild } from './wildcards.ts';
import { pick, seasonOf, spellAt, type Spell } from './season.ts';
import { DAYS, REGIMES, RESULTS, SHOCK, WORLD, type DayKind, type Regime } from './settings.ts';

/** News reaching a company: how far it moves worth, and what it does to belief. */
export interface Heard { readonly tick: Tick; readonly company: number; /** A logarithm. */ readonly truth: number; readonly shock: Shock }

/** One session as the world settled it, before anyone trades. Its moves run from the open to the close, in usual days of each. */
export interface Session extends Moves {
  readonly date: Day;
  /** The weather, how many sessions it had held before this one, and what kind of day this is. */
  readonly regime: Regime; readonly held: number; readonly kind: DayKind;
  /** The cause that set off a correction today, by its place in `CUES`. */
  readonly shock?: number;
  /** How rough the day is, against a usual one of 1, and how closely shares follow the market. */
  readonly storm: number; readonly tight: number;
  /** The same for what an industry does, for each company's own moves, and for all that moves a company. */
  readonly mild: number; readonly stirs: readonly number[]; readonly storms: readonly number[];
  /** What the same things did overnight. */
  readonly night: Moves;
  /** How far each company moved because of what it told after the last close, or others did, as a logarithm. */
  readonly evening: readonly number[];
  /** Each company's trade, against its usual day. */
  readonly busy: readonly number[];
  /** Worth at the open and at the close, as logarithms from where the world began. */
  readonly opens: readonly number[]; readonly closes: readonly number[];
  /** Where each cause stands at the open and at the close, in its own usual days from where the world began. */
  readonly stands: { readonly opens: readonly number[]; readonly closes: readonly number[] };
  /** What the calendar prints while the exchange is open, and who tells their results after the close. */
  readonly events: readonly Event[]; readonly tonight: readonly Report[];
  readonly news: readonly Heard[];
  /** Something rare that happens today. */
  readonly wild?: Wild;
}

const NIGHT = Math.sqrt(WORLD.overnight.rest), DAY = Math.sqrt(1 - WORLD.overnight.rest), HALF_NORMAL = Math.sqrt(2 / Math.PI), FLOWS = causeAt('flows');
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

/** What the ordinary wire of a day, and the calendar's events on it, do to all fifty companies on a day of usual roughness. */
function newsOf(seed: string, date: Day, events: readonly Event[], wild: Wild | undefined): Heard[] {
  const into: Heard[] = [], news = new News({ date, wire: 'normal' }, `${seed} ${date}`, COMPANIES, COMPANIES.map((_, i) => new Listener(into, i)), events, wild);
  for (let tick = news.due(); tick < Infinity; tick = news.due()) news.act(tick);
  return into;
}

/**
 * One world: what every company is worth on every date, before anyone trades, and what moved it. Each day is drawn from the seed and its
 * own date, so the past, today and tomorrow come from one path. It is worked out a day at a time from where the calendar
 * begins, and then moved so that every company, and every cause, passes through its known level on the day the levels are from.
 */
export class World {
  readonly seed: string;
  private readonly sessions: Session[] = [];
  /** The roughness of the next day, as a logarithm around its middle. */
  private rough = 0;
  /** The mood each company is in, which makes its days rough and busy. */
  private readonly moods: number[] = COMPANIES.map(() => 0);
  /** What is still to come out of each company's last results, in its usual days. */
  private readonly slow: number[] = COMPANIES.map(() => 0);
  private season: { quarter: Day; spells: Spell[]; begins: number; reports: Report[] } | undefined;
  private readonly from: readonly number[];
  private readonly stood: readonly number[];
  private large: Institutions | undefined;

  constructor(seed: string) {
    this.seed = seed;
    const { closes, stands } = this.session(this.placeOf(LEVELS_AT));
    this.from = COMPANIES.map((c, i) => ln(c.level) - closes[i]!);
    this.stood = stands.closes;
  }

  /** The institutions and their large orders. They are worked out when somebody first asks. */
  get institutions(): Institutions { return this.large ??= new Institutions(this); }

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

  /** Where a cause stands when it has come so many of its usual days from where the world began. One that starts again each morning is counted from there. */
  levelOf(cause: number, stands: number): number {
    const { level } = CUES[cause]!, { day, plain, keeps } = CAUSE_SETTINGS[cause]!, moved = day * (stands - (keeps === 0 ? 0 : this.stood[cause]!));
    return plain ? level + moved : level * exp(moved);
  }
  cause(cause: number, place: number, when: 'opens' | 'closes'): number { return this.levelOf(cause, this.session(place).stands[when][cause]!); }

  /** The season that a date falls in: its weather, and what companies tell in it. */
  private seasonAt(date: Day): NonNullable<World['season']> {
    const { ended, tellBy } = quarterBefore(date);
    if (this.season?.quarter !== ended) this.season = { quarter: ended, spells: seasonOf(this.seed, ended), begins: this.sessions.length, reports: reportsOf(this.seed, ended, tellBy) };
    return this.season;
  }

  private next(): Session {
    const before = this.sessions[this.sessions.length - 1], date = dates[this.sessions.length]!, seed = `${this.seed} ${date}`, { storm: s, busy, moods, overnight } = WORLD;
    const { spells, begins, reports } = this.seasonAt(date), { spell, day: held } = spellAt(spells, this.sessions.length - begins), weather = REGIMES[spell.regime], told = reports.filter((r) => r.date === date), tonight = told.filter((r) => !r.inHours);
    const shocked = held === 0 && spell.shock !== undefined ? SHOCK.causes[spell.shock]! : undefined, shock = shocked && causeAt(shocked[0]);

    // What kind of day it is. The calendar settles it when it has something to say, and the weather sets the odds of the rest.
    const draws = stream(seed, 'kind'), kinds = Object.keys(weather.days) as Exclude<DayKind, 'event'>[], drawn = kinds[pick(draws, kinds, (k) => weather.days[k])]!, push = (by: readonly number[]) => by[0]! + by[1]! * Math.abs(draws.normal());
    const calls = fixturesOn(date).some((f) => f === 'policy' || f === 'budget') || told.length >= DAYS.manyResults, kind: DayKind = calls ? 'event' : shocked ? 'gap' : drawn, shape = DAYS[kind];
    const storm = Math.max(s.limits[0]!, Math.min(s.limits[1]!, s.scale * weather.storm * ('storm' in shape ? shape.storm : 1) * exp(this.rough - SPREAD + s.daily * draws.normal()))), { tight, loose } = weather, lean = (k: keyof typeof weather.leans) => weather.leans[k] ?? 0;

    // Every company has moods of its own, and its own moves follow only part of the market's roughness.
    const mood = stream(seed, 'moods'), keeps = moods.lasts, mild = exp(moods.follows * ln(storm)), busier = busy.all * mood.normal();
    this.moods.forEach((x, i) => { this.moods[i] = keeps * x + Math.sqrt(1 - keeps * keeps) * mood.normal(); });
    const stirs = this.moods.map((x) => mild * exp(moods.rough * (x - moods.rough))), storms = stirs.map((x, i) => roughnessOf(i, storm, mild, x));

    const market = stream(seed, 'market'), shared = stream(seed, 'industries'), own = stream(seed, 'companies'), all = drawCauses(stream(seed, 'causes'));
    const night = { market: market.normal() * MARKET_OWN.night, causes: all.night, industries: INDUSTRIES.map(() => shared.normal() * NIGHT), own: COMPANIES.map(() => own.normal() * NIGHT) };
    const day = { market: market.normal() * MARKET_OWN.day, causes: all.day, industries: INDUSTRIES.map(() => shared.normal() * DAY), own: COMPANIES.map(() => own.normal() * DAY) };
    CUES.forEach((c, k) => { const part = CAUSE_SETTINGS[k]!.night; night.causes[k]! += lean(c.id) * part; day.causes[k]! += lean(c.id) * (1 - part); });
    night.market += lean('market') * overnight.market;
    day.market += lean('market') * (1 - overnight.market);
    if ('night' in shape) { night.market *= shape.night; night.causes = night.causes.map((c) => c * shape.night); }
    else {
      // A gap has one way, and everything overnight leans it.
      const way: Way = night.market + 0.6 * night.causes[causeAt('us')]! < 0 ? -1 : 1, by = push(shape.push);
      night.market = way * MARKET_OWN.night * by;
      night.causes = night.causes.map((c, k) => (k === causeAt('us') ? way * by : c));
    }
    if ('day' in shape) { day.market *= shape.day; day.causes[FLOWS]! *= shape.day; }
    else {
      const way: Way = day.market + day.causes[FLOWS]! * 0.5 < 0 ? -1 : 1, by = push(shape.push);
      day.market = way * MARKET_OWN.day * by;
      day.causes[FLOWS] = way * by;
    }
    if (shocked) { const at = shock!, by = shocked[2] * push(SHOCK.push); if (CAUSE_SETTINGS[at]!.night > 0) night.causes[at] = by; else day.causes[at] = by; night.market += SHOCK.fear; }

    const rough = (of: typeof day): Moves => ({ market: storm * tight * of.market, causes: of.causes.map((x) => storm * x), industries: of.industries.map((x) => mild * loose * x), own: of.own.map((x, i) => stirs[i]! * loose * x) });
    const byNight = rough(night), byDay = rough(day), known = eventsOf(this.seed, date, told, storm, tight), wild = clearOf(wildOn(this.seed, date, calls), known), line = wild && wildEvent(this.seed, date, wild, storm, tight), events = [...known, ...(line ? [line] : [])].sort((a, b) => a.tick - b.tick), news = newsOf(this.seed, date, events, wild);
    // Part of what a company told comes out slowly, and it goes into the company's own moves.
    (byDay.own as number[]).forEach((x, i) => { const now = (1 - RESULTS.slowKeeps) * this.slow[i]!; this.slow[i]! -= now; (byDay.own as number[])[i] = x + now * COMPANIES[i]!.volatility / LOADS[i]!.own; });
    const evening = COMPANIES.map(() => 0);
    for (const { company, by } of before?.tonight ?? []) { evening[company]! += by * (1 - RESULTS.slow) * COMPANIES[company]!.volatility; for (const p of PEERS[company]!) evening[p]! += by * RESULTS.peers * COMPANIES[p]!.volatility; }
    for (const { company, by } of told) this.slow[company] = by * RESULTS.slow;
    for (const { company, truth, shock: { drifts } } of news) if (drifts) this.slow[company]! += drifts * truth / COMPANIES[company]!.volatility;

    const opens = COMPANIES.map((_, i) => (before?.closes[i] ?? 0) + moveOf(i, byNight, tight) + evening[i]!), closes = opens.map((o, i) => o + moveOf(i, byDay, tight));
    for (const n of news) closes[n.company]! += storm * n.truth;
    const stand = CUES.map((_, k) => (before?.stands.closes[k] ?? 0) * CAUSE_SETTINGS[k]!.keeps + byNight.causes[k]!), jumps = CUES.map((_, k) => events.reduce((a, e) => a + (e.cause?.at === k ? e.cause.by : 0), 0));
    const z = (night.market + day.market + 0.4 * (night.causes[causeAt('us')]! + day.causes[FLOWS]!)) / s.moves, telling = new Set([...told.filter((r) => r.inHours), ...(before?.tonight ?? [])].map((r) => r.company));
    this.rough = s.lasts * this.rough + s.surprise * (Math.abs(z) - HALF_NORMAL) - s.fall * z;
    return {
      date, regime: spell.regime, held, kind, ...(shock === undefined ? {} : { shock }), storm, tight, mild, stirs, storms, ...byDay, night: byNight, evening,
      busy: storms.map((x, i) => x * exp(busier + busy.mood * this.moods[i]! + busy.own * own.normal() - (busy.all * busy.all + busy.mood * busy.mood + busy.own * busy.own) / 2) * (telling.has(i) ? RESULTS.busier : 1)), opens, closes,
      stands: { opens: stand, closes: stand.map((x, k) => x + byDay.causes[k]! + jumps[k]!) }, events, tonight, news, ...(wild ? { wild } : {}),
    };
  }
}

/** Who tells their results around a session, with the numbers they tell. Whoever shows it keeps back what has not been told yet. */
export function resultsAround(world: World, place: number): Result[] {
  const { date, events, tonight } = world.session(place), quarter = quarterBefore(date).ended, before = place > 0 ? world.session(place - 1) : undefined;
  const told = (when: Result['when'], company: number, growth: Figure, margin: Figure, quarter: Day): Result => ({ ticker: COMPANIES[company]!.id, quarter, when, expected: { growth: growth.expected, margin: margin.expected }, actual: { growth: growth.actual, margin: margin.actual } });
  return [
    ...(before?.tonight ?? []).map((r) => told('last evening', r.company, r.growth, r.margin, quarterBefore(before!.date).ended)),
    ...events.flatMap((e) => (e.kind === 'result' ? [told('today', e.company, e.figures[0]!, e.figures[1]!, quarter)] : [])),
    ...tonight.map((r) => told('this evening', r.company, r.growth, r.margin, quarter)),
  ];
}

/** Who is to tell their results on a day. Companies say so well ahead. */
export function resultsOn(seed: string, date: Day): Ticker[] { const world = worldOf(seed); return resultsAround(world, world.placeOf(date)).filter((r) => r.when !== 'last evening').map((r) => r.ticker); }

const known = new Map<string, World>();
/** The world of a seed. The last few asked for are kept, because working one out takes a moment. */
export function worldOf(seed: string): World {
  const world = known.get(seed) ?? new World(seed);
  known.delete(seed);
  known.set(seed, world);
  if (known.size > 3) known.delete(known.keys().next().value!);
  return world;
}
