import { join, MINUTE, MINUTES, type Bar } from '../bars.ts';
import type { Day } from '../calendar.ts';
import { Value } from '../crowd/value.ts';
import { exp, ln } from '../maths.ts';
import { stream, type Stream } from '../random.ts';
import { COMPANIES, CUES, HOURS, tickSize, tickSizeDay, type CueId } from '../rulebook.ts';
import type { Paise, Tick, Ticker } from '../units.ts';
import { MARKET_LOADS } from './causes.ts';
import { companyHours, marketHours } from './hours.ts';
import { LOADS, moveOf } from './loads.ts';
import { SKETCH } from './settings.ts';
import { CAUSE_PATHS, INDUSTRY_PATHS, MARKET_PATH, minutesOf, ownPath, type Path } from './tides.ts';
import { worldOf, type Heard, type Session, type World } from './world.ts';

/** The step of a company's prices in a session, set by what it was worth when the month before ended. */
export function tickOn(world: World, place: number, company: number): Paise {
  const { date } = world.session(place), sets = tickSizeDay(date);
  return tickSize('shares', world.worth(company, world.reaches(sets) ? world.placeOf(sets) : place, 'closes'));
}

/** What the crowd made of one company's news through a session, told as time goes on. */
class Told {
  readonly opens: number;
  private readonly value: Value;
  private readonly news: readonly Heard[];
  private readonly storm: number;
  private next = 0;

  constructor(world: World, place: number, company: number) {
    const { news, storm } = world.session(place);
    this.opens = world.worth(company, place, 'opens');
    this.value = new Value(this.opens);
    this.news = news.filter((n) => n.company === company);
    this.storm = storm;
  }

  /** What a share is believed to be worth at a tick, when the world has moved it by so much since the open. */
  belief(moved: number, tick: Tick): number {
    this.value.quiet = this.opens * exp(moved);
    for (; this.next < this.news.length && this.news[this.next]!.tick < tick; this.next++) { const { shock, tick: at } = this.news[this.next]!; this.value.hear({ ...shock, belief: shock.belief * this.storm }, at); }
    return this.value.belief(tick);
  }
  dispute(tick: Tick): number { return this.value.dispute(tick); }

  /** How far news stirred the minute that ends at a tick, and the share of that minute left once the last of it landed. */
  stir(ends: Tick): { stir: number; left: number } {
    let stir = 0, left = 0;
    for (const { tick, shock } of this.news) {
      if (tick >= ends) break;
      stir += shock.stir * Math.max(0, Math.min(ends, tick + SKETCH.stir.lasts) - Math.max(ends - MINUTE, tick)) / MINUTE;
      left = Math.max(0, tick - ends + MINUTE) / MINUTE;
    }
    return { stir, left: 1 - left };
  }
}

/** One usual minute of a company in a session, as a logarithm. */
const minuteIn = ({ storms }: Session, company: number): number => COMPANIES[company]!.volatility * storms[company]! * Math.sqrt(LOADS[company]!.day / MINUTES);
const rounded = (px: number, tick: Paise): Paise => Math.max(1, Math.round(px / tick)) * tick;

/** How far past the higher of its two ends a price gets that wanders between them, or below the lower. The first three are logarithms, and `luck` runs from 0 to 1. */
const past = (move: number, wander: number, luck: number): number => (Math.sqrt(move * move - 2 * wander * wander * ln(1 - luck)) - Math.abs(move)) / 2;
/** Two draws of luck, for how far a price gets each way. Often the second is the first turned round. */
const twoWays = (draws: Stream): [number, number] => { const up = draws.next(), turns = draws.next() < SKETCH.oneWay, down = draws.next(); return [up, turns ? 1 - up : down]; };

/** Where a session's first auction opened a company, as a logarithm. */
const openIn = (world: World, place: number, company: number): number => {
  const session = world.session(place);
  return ln(world.worth(company, place, 'opens')) + SKETCH.open * minuteIn(session, company) * stream(`${world.seed} ${session.date}`, 'open', COMPANIES[company]!.id).normal();
};
/** Where a session closed. It needs no more than the day's end, so every company's is ready at once. */
export function closeOf(world: World, place: number, company: number): Paise {
  const session = world.session(place), { date, tight } = session, moved = moveOf(company, session, tight);
  const stray = SKETCH.close * stream(`${world.seed} ${date}`, 'close', COMPANIES[company]!.id).normal();
  return rounded(new Told(world, place, company).belief(moved, HOURS.closes) * exp(stray * minuteIn(session, company)), tickOn(world, place, company));
}
/** Shares that usually change hands in a session. */
const sharesIn = (world: World, place: number, company: number): number => COMPANIES[company]!.turnover * 100 / world.worth(company, place, 'opens') * world.session(place).busy[company]!;

/** What one trades in the end. No two days with the same news and the same mood trade quite the same. */
const volumeOf = (world: World, place: number, company: number): number => sharesIn(world, place, company) * SKETCH.day.volume * exp(SKETCH.day.differs * stream(`${world.seed} ${world.session(place).date}`, 'volume', COMPANIES[company]!.id).normal());

/** A session as one bar. It opens and closes where its minutes do, and its high and low are drawn at once. */
export function dayIn(world: World, place: number, company: number): Bar {
  const session = world.session(place), { date } = session, { day } = SKETCH, tick = tickOn(world, place, company), draws = stream(`${world.seed} ${date}`, 'day', COMPANIES[company]!.id);
  const from = openIn(world, place, company), close = closeOf(world, place, company), to = ln(close), wander = day.wander * minuteIn(session, company) * Math.sqrt(MINUTES), move = to - from, [up, down] = twoWays(draws);
  const high = rounded(exp(Math.max(from, to) + past(move, wander, up)), tick), low = rounded(exp(Math.min(from, to) - past(move, wander, down)), tick);
  return { date, tick: HOURS.opens, open: rounded(exp(from), tick), high, low, close, volume: Math.round(volumeOf(world, place, company)) };
}

/** The paths through a session's minutes that many companies share, as every one of them would draw them. They are kept, because a chart asks for thirty sessions of one company after another. */
interface Shared { readonly market: Float64Array; readonly causes: readonly Float64Array[]; readonly industries: readonly Float64Array[] }
const shared = new WeakMap<Session, Shared>();
function sharedIn(world: World, session: Session): Shared {
  let found = shared.get(session);
  if (!found) {
    const seed = `${world.seed} ${session.date}`, { storm, mild } = session, all = (path: Path, move: number, rough = storm) => { const minutes = minutesOf(seed, path, move, marketHours(seed), rough); return Float64Array.from({ length: MINUTES }, () => minutes.next()); };
    const causes = CAUSE_PATHS.map((path, k) => (path.goes > 0 ? all(path, session.causes[k]!) : new Float64Array(MINUTES))), market = all(MARKET_PATH, session.market);
    // What the causes do to the market goes into its path, so that a company adds only what they do to it beyond that.
    causes.forEach((c, k) => c.forEach((x, i) => { market[i]! += session.tight * MARKET_LOADS[k]! * x; }));
    shared.set(session, found = { market, causes, industries: INDUSTRY_PATHS.map((path, i) => all(path, session.industries[i]!, mild)) });
  }
  return found;
}

/** A session's minutes as they would look on a chart. The path is the one the live day follows, and the trading around it is sketched. */
export function minutesIn(world: World, place: number, company: number): Bar[] {
  const session = world.session(place), { date } = session, { id } = COMPANIES[company]!, load = LOADS[company]!, s = SKETCH, seed = `${world.seed} ${date}`;
  const { market, causes, industries } = sharedIn(world, session), industry = industries[load.industry]!, hours = companyHours(seed, company), own = minutesOf(seed, ownPath(company), session.own[company]!, hours, session.stirs[company]!), follows = load.causes.flatMap((much, k) => (much === 0 ? [] : [{ much, path: causes[k]! }]));
  const crowd = new Told(world, place, company), draws = stream(seed, 'sketch', id), minute = minuteIn(session, company), tick = tickOn(world, place, company), wide = tick / crowd.opens / minute;
  const day = sharesIn(world, place, company), auction = (share: number) => day * share * exp(s.auctions.differs * draws.normal()), px = (at: number) => rounded(exp(at), tick), bars: Bar[] = [];
  const gap = minute * Math.sqrt(s.gap * s.gap + s.gapTick * s.gapTick * wide * wide), wander = (move: number, lively: number, luck: number) => past(s.heeds * move, s.wander * (1 + s.wanderTick * wide) * lively * exp(s.wanders * draws.normal()), luck);
  let quiet = 0, before = s.usualRange, belief = ln(crowd.opens), last = openIn(world, place, company), stray = last - belief;
  for (let i = 0; i < MINUTES; i++) {
    const starts = HOURS.opens + i * MINUTE, ends = starts + MINUTE, moved = load.market * market[i]! + load.shared * industry[i]! + load.own * own.next() + follows.reduce((sum, { much, path }) => sum + much * path[i]!, 0);
    const now = ln(crowd.belief(moved, ends)), news = now - belief - (moved - quiet), apart = crowd.dispute(ends) / minute, disputed = Math.min(s.dispute.limit, s.dispute.adds * apart * apart), { stir, left } = crowd.stir(ends);
    const heat = ln(hours.moves[i]!), lively = (much: number, hour: number) => minute * exp(much * (before - s.usualRange) + hour * heat), lurch = draws.next() < s.lurch.chance ? s.lurch.times : 1;
    stray = s.keeps * stray - s.lags * (moved - quiet) - (1 - s.catchesNews * left) * news + s.strays * lurch * lively(s.lively.strays, s.hours.strays) * draws.normal();
    quiet = moved;
    belief = now;
    const from = i === 0 ? last : last + gap * draws.normal(), to = belief + stray + s.pushes * lively(s.lively.strays, s.hours.strays) * draws.normal(), wild = lively(s.lively.wanders, s.hours.wanders) * (1 + s.stir.wander * stir + disputed), [up, down] = twoWays(draws);
    const high = Math.max(from, to) + wander(to - from, wild, up), low = Math.min(from, to) - wander(to - from, wild, down);
    before = Math.min(s.volume.rangeLimit, (high - low) / minute);
    const volume = day / MINUTES * exp(s.volume.still + s.hours.volume * ln(hours.trade[i]!) + s.volume.range * before + s.volume.stray * Math.min(s.volume.rangeLimit, Math.abs(stray) / minute) + s.volume.stir * stir + disputed + s.volume.differs * draws.normal());
    bars.push({ date, tick: starts, open: px(from), high: px(high), low: px(low), close: px(to), volume: Math.max(1, Math.round(volume)) });
    last = to;
  }
  const first = bars[0]!, end = bars[MINUTES - 1]!;
  first.volume += Math.round(auction(s.auctions.open));
  end.volume += Math.round(auction(s.auctions.close));
  // The minutes share out what the day trades.
  const share = volumeOf(world, place, company) / bars.reduce((sum, b) => sum + b.volume, 0);
  for (const b of bars) b.volume = Math.max(1, Math.round(b.volume * share));
  end.close = closeOf(world, place, company);
  end.high = Math.max(end.high, end.close);
  end.low = Math.min(end.low, end.close);
  return bars;
}

/** Everything a chart may show from before a day. It holds no truth: only prices and sizes as they traded. */
export interface History {
  /** The minutes of the last so many sessions, thirty at most, the oldest first. The last one closes where the day's previous close stands. */
  minutes(ticker: Ticker, sessions: number): Bar[];
  /** One bar for each of the last so many sessions. */
  days(ticker: Ticker, sessions: number): Bar[];
  /** Where an outside cause stood at the close of each of the last so many sessions. */
  cue(id: CueId, sessions: number): { readonly date: Day; readonly close: number }[];
}

/** The past of a day in a world. */
export function openHistory(seed: string, date: Day): History {
  const world = worldOf(seed), today = world.placeOf(date);
  const past = <T>(ticker: Ticker, sessions: number, draw: (place: number, company: number) => T, of: readonly { readonly id: string }[] = COMPANIES): T[] => {
    const company = of.findIndex((c) => c.id === ticker);
    if (company < 0) throw new RangeError(`There is no company ${ticker}`);
    if (!Number.isInteger(sessions) || sessions < 0) throw new RangeError(`There are no ${sessions} sessions`);
    const from = Math.max(0, today - sessions);
    return Array.from({ length: today - from }, (_, i) => draw(from + i, company));
  };
  return {
    minutes(ticker, sessions) {
      if (sessions > SKETCH.sessions) throw new RangeError(`Minutes go back ${SKETCH.sessions} sessions, not ${sessions}`);
      return past(ticker, sessions, (place, company) => minutesIn(world, place, company)).flat();
    },
    days: (ticker, sessions) => past(ticker, sessions, (place, company) => (today - place <= SKETCH.sessions ? join(minutesIn(world, place, company)) : dayIn(world, place, company))),
    cue: (id, sessions) => past(id, sessions, (place, cause) => ({ date: world.session(place).date, close: world.cause(cause, place, 'closes') }), CUES),
  };
}
