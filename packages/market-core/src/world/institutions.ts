import { fixturesOn, tradingDay } from '../calendar.ts';
import { freeze } from '../copy.ts';
import { stream, type Stream } from '../random.ts';
import { COMPANIES } from '../rulebook.ts';
import type { Paise, Way } from '../units.ts';
import { causeAt } from './causes.ts';
import { INSTITUTIONS, PLANS, WORLD, type HouseKind } from './settings.ts';
import type { World } from './world.ts';

/**
 * How an order is worked. `steady` spreads it over the hours. `patient` waits at the best price and hurries only when it falls behind.
 * `level` rests at one price and takes whatever comes to it. `close` goes into the closing auction.
 */
export type Style = 'steady' | 'patient' | 'level' | 'close';
/** Why an institution wants it. */
export type Reason = 'risk' | 'rotation' | 'monthly money' | 'dip' | 'profits' | 'cheap' | 'dear' | 'money in and out' | 'rebalance' | 'momentum' | 'stretched';

/** One large order of an institution, which can take days to fill. It is settled before the day opens, and how it is worked is left to chance. */
export interface Parent {
  /** Its number, the same on every day it runs. */
  readonly id: number;
  /** The institution, by its place in `INSTITUTIONS`, and the company, by its place among the fifty. */
  readonly who: number; readonly company: number;
  readonly way: Way; readonly why: Reason; readonly style: Style;
  /** Shares it is for in all. */
  readonly total: number;
  /** The session it began on, by its place in the calendar, and how many it was given. */
  readonly began: number; readonly sessions: number;
  /** It never trades at a worse price than this. */
  readonly limit?: Paise;
}
/** What one large order has to do on one day. */
export interface Program extends Parent {
  /** Shares it had by last night, and how many it is after today. */
  readonly before: number; readonly today: number;
  /** Which day of its own this is, from 1. */
  readonly day: number;
}

interface Live { parent: Parent; done: number }
interface Kept { at: number; live: Live[]; held: Float64Array[]; next: number }

const US = causeAt('us'), FLOWS = causeAt('flows'), RUPEE = causeAt('rupee');
/** Shares of each company that usually change hands in a day, at the level where the world began. */
export const USUAL_SHARES: readonly number[] = COMPANIES.map((c) => c.turnover * 100 / c.level);
const CRORE = 1e9, INDEX_WEIGHT = COMPANIES.reduce((sum, c) => sum + c.weight, 0);
const clamp = (x: number, low: number, high: number): number => Math.max(low, Math.min(high, x));
/** Sessions whose plans are kept at hand. Asking for an older day works them out again. */
const KEPT = 64;

/** The large hands of one world: what each institution holds, what it wants next, and how far each of its orders had come by any morning. */
export class Institutions {
  private readonly world: World;
  private readonly kept = new Map<number, { readonly programs: readonly Program[]; readonly held: readonly Float64Array[] }>();
  private now: Kept;

  constructor(world: World) { this.world = world; this.now = this.start(); }

  /** Every order that is to be worked in a session, in the order they were given. */
  on(place: number): readonly Program[] { return this.reach(place).programs; }
  /** What an institution holds of each company on the morning of a session. */
  held(place: number, who: number): readonly number[] { return [...this.reach(place).held[who]!]; }

  private start(): Kept {
    // What they begin with follows the main index, and each has tastes of its own.
    const held = INSTITUTIONS.map(({ crore, taste }, who) => {
      const draws = stream(this.world.seed, 'portfolio', who), share = COMPANIES.map((c) => c.weight * clamp(1 + taste * draws.normal(), 0.1, 2.5)), whole = share.reduce((a, b) => a + b, 0);
      return Float64Array.from(COMPANIES, (c, i) => Math.round(crore * CRORE * share[i]! / whole / c.level));
    });
    return { at: 0, live: [], held, next: 1 };
  }

  private reach(place: number): { readonly programs: readonly Program[]; readonly held: readonly Float64Array[] } {
    if (place < this.now.at && !this.kept.has(place)) { this.kept.clear(); this.now = this.start(); }
    while (this.now.at <= place) {
      const near = this.now.at > place - KEPT, held = near ? this.now.held.map((h) => h.slice()) : this.now.held, programs = this.next(this.now);
      if (near) this.kept.set(this.now.at, { programs: freeze([...programs, ...this.index(held, this.now.at)]), held });
      this.kept.delete(this.now.at - KEPT);
      this.settle(this.now, programs);
      this.now.at++;
    }
    return this.kept.get(place)!;
  }

  /** What the world says came of a day's orders. A limit that the price never reached leaves its order waiting. */
  private settle(now: Kept, programs: readonly Program[]): void {
    for (const p of programs) {
      const live = now.live.find((l) => l.parent.id === p.id)!;
      let reached = 1;
      if (p.limit !== undefined) {
        const open = this.world.worth(p.company, now.at, 'opens'), close = this.world.worth(p.company, now.at, 'closes'), low = Math.min(open, close), high = Math.max(open, close);
        reached = clamp((p.way === 1 ? p.limit - low : high - p.limit) / Math.max(1, high - low), 0, 1);
      }
      const done = Math.round(p.today * reached);
      now.held[p.who]![p.company]! += p.way * done;
      live.done += done;
    }
    now.live = now.live.filter((l) => l.done < l.parent.total && now.at + 1 < l.parent.began + l.parent.sessions);
  }

  private next(now: Kept): Program[] {
    const { world } = this, { at } = now, session = world.session(at), seed = `${world.seed} ${session.date}`;
    if (at > 0) INSTITUTIONS.forEach((_, who) => this.review(now, who, stream(seed, 'plans', who)));
    return now.live.map(({ parent, done }): Program => {
      const left = parent.total - done, day = at - parent.began + 1, even = left / (parent.sessions - day + 1), { kind } = INSTITUTIONS[parent.who]!;
      // What foreign funds do together on a day is the flow that the day's figure tells of, so each does more of what goes its way.
      const leans = kind === 'foreign fund' ? clamp(1 + PLANS.foreign.leans * parent.way * session.causes[FLOWS]!, 0, 2.5) : 1;
      const today = parent.style === 'level' ? Math.min(left, PLANS.insurer.takes * USUAL_SHARES[parent.company]!) : Math.min(left, even * leans, PLANS.hurry * USUAL_SHARES[parent.company]!);
      return { ...parent, before: done, today: Math.round(today), day };
    }).filter((p) => p.today > 0);
  }

  /** Index funds hold what the index holds, so money that comes or goes moves every company at once, and a new make-up of the index moves some of them a long way. */
  private index(held: readonly Float64Array[], at: number): Program[] {
    const { world } = this, { date } = world.session(at), { index } = PLANS, out: Program[] = [], rebalance = fixturesOn(date).includes('rebalance'), changes = stream(`${world.seed} ${date}`, 'rebalance');
    const shifts = COMPANIES.map(() => { const comes = changes.next() < index.rebalance.share, by = (index.rebalance.by[0]! + index.rebalance.by[1]! * changes.next()) * (changes.next() < 0.5 ? 1 : -1); return rebalance && comes ? by : 0; });
    INSTITUTIONS.forEach(({ kind }, who) => {
      if (kind !== 'index fund') return;
      const money = index.money * (index.grows + stream(`${world.seed} ${date}`, 'plans', who).normal());
      COMPANIES.forEach((_, company) => {
        const shift = shifts[company]!, want = held[who]![company]! * (money + shift), total = Math.round(Math.min(Math.abs(want), (shift ? index.rebalance.most : index.most) * USUAL_SHARES[company]!));
        // These are told apart from the numbers the longer orders use by where they start.
        if (total > 0) out.push({ id: 1_000_000 + (at * INSTITUTIONS.length + who) * COMPANIES.length + company, who, company, way: want < 0 ? -1 : 1, why: shift ? 'rebalance' : 'money in and out', style: 'close', total, began: at, sessions: 1, before: 0, today: total, day: 1 });
      });
    });
    return out;
  }

  /** What an institution decides this morning, from what anyone could know last night. */
  private review(now: Kept, who: number, draws: Stream): void {
    const { kind } = INSTITUTIONS[who]!, { at } = now, due = (every: number) => (at + who) % every === 0;
    if (kind === 'foreign fund' && due(PLANS.foreign.every)) this.foreign(now, who, draws);
    else if (kind === 'domestic fund') this.domestic(now, who, draws);
    else if (kind === 'insurer' && due(PLANS.insurer.every)) this.insurer(now, who, draws);
    else if (kind === 'quant fund') this.quant(now, who, draws);
  }

  /** Foreign funds look at the world and the rupee. When both turn they sell for days, and they come back the same way. Otherwise they move from one company to another. */
  private foreign(now: Kept, who: number, draws: Stream): void {
    const { foreign } = PLANS, us = this.recent(now.at, US, foreign.looks), rupee = this.recent(now.at, RUPEE, foreign.looks), flows = this.recent(now.at, FLOWS, foreign.looks), both = us * rupee < 0 && Math.min(Math.abs(us), Math.abs(rupee)) > foreign.both ? foreign.bothTimes : 1;
    const mood = both * (us - rupee) / 2 + foreign.follows * flows + foreign.taste * draws.normal(), sure = Math.min(foreign.most, Math.abs(mood)), rotates = sure < foreign.moves;
    const heavy = this.choose(draws, rotates ? foreign.rotates : foreign.names, (i) => COMPANIES[i]!.weight * (1 + foreign.heavy * COMPANIES[i]!.weight / INDEX_WEIGHT));
    heavy.forEach((company, n) => {
      const way: Way = rotates ? (n % 2 ? -1 : 1) : mood < 0 ? -1 : 1, sessions = this.length(draws, foreign.sessions);
      this.give(now, who, company, way, rotates ? 'rotation' : 'risk', 'steady', now.held[who]![company]! * foreign.share * (rotates ? foreign.moves : sure) * (0.6 + 0.8 * draws.next()), sessions, foreign.a_day);
    });
  }

  /** Domestic funds get their savers' money at the start of each month, and spend it on the spot. They also buy what has fallen, and sell some of what has run. */
  private domestic(now: Kept, who: number, draws: Stream): void {
    const { domestic } = PLANS, { at } = now, { date } = this.world.session(at), first = tradingDay(date, -1).slice(0, 7) !== date.slice(0, 7);
    if (first) for (const company of this.choose(draws, domestic.names, (i) => now.held[who]![i]! * COMPANIES[i]!.level)) this.give(now, who, company, 1, 'monthly money', 'patient', now.held[who]![company]! * domestic.money * (0.6 + 0.8 * draws.next()), domestic.spends, domestic.a_day);
    for (const company of this.choose(draws, domestic.looks, (i) => now.held[who]![i]! * COMPANIES[i]!.level)) {
      const fell = this.ran(at, company, domestic.dip.over), rose = this.ran(at, company, domestic.profits.over), luck = draws.next(), size = 0.6 + 0.8 * draws.next(), dip = fell < -domestic.dip.by, sells = !dip && rose > domestic.profits.by, { share, sessions } = dip ? domestic.dip : domestic.profits, days = this.length(draws, sessions);
      if ((!dip && !sells) || luck > domestic.acts) continue;
      const way: Way = dip ? 1 : -1;
      this.give(now, who, company, way, dip ? 'dip' : 'profits', 'patient', now.held[who]![company]! * share * size, days, domestic.a_day, this.price(at, company) * (1 + way * domestic.chases * COMPANIES[company]!.volatility));
    }
  }

  /** Insurers look for what is cheap against its own past, name a price, and wait there for as long as it takes. */
  private insurer(now: Kept, who: number, draws: Stream): void {
    const { insurer } = PLANS, { at } = now;
    for (const company of this.choose(draws, insurer.looks, (i) => now.held[who]![i]! * COMPANIES[i]!.level)) {
      const stands = this.against(at, company, insurer.over), below = insurer.below[0]! + insurer.below[1]! * draws.next(), size = 0.6 + 0.8 * draws.next(), days = this.length(draws, insurer.sessions), way: Way = stands < 0 ? 1 : -1;
      if (Math.abs(stands) < insurer.by) continue;
      const near = this.price(at, company) * (1 - way * below * COMPANIES[company]!.volatility);
      this.give(now, who, company, way, way === 1 ? 'cheap' : 'dear', 'level', now.held[who]![company]! * insurer.share * size, days, insurer.a_day, roundNear(near));
    }
  }

  /** Quant funds rank every company by how far it has run. Most go along with it, and the last one bets on what has stretched too far. */
  private quant(now: Kept, who: number, draws: Stream): void {
    const { quant } = PLANS, { at } = now, fades = INSTITUTIONS[who]!.fades === true, rule = fades ? quant.fade : quant.follow;
    if ((at + who) % rule.every !== 0) return;
    const ranked = COMPANIES.map((_, i) => ({ i, run: this.ran(at, i, rule.over) })).sort((a, b) => b.run - a.run || a.i - b.i), ends = [...ranked.slice(0, rule.names), ...ranked.slice(-rule.names)];
    for (const { i, run } of ends) {
      const size = 0.6 + 0.8 * draws.next(), days = this.length(draws, rule.sessions);
      if (Math.abs(run) < rule.by) continue;
      this.give(now, who, i, (run > 0) === fades ? -1 : 1, fades ? 'stretched' : 'momentum', 'steady', USUAL_SHARES[i]! * quant.share * size, days, quant.a_day);
    }
  }

  /** Gives an order, unless the institution already has one in the company the same way. One that goes the other way takes the old one's place. */
  private give(now: Kept, who: number, company: number, way: Way, why: Reason, style: Style, want: number, sessions: number, aDay: number, limit?: number): void {
    const old = now.live.find((l) => l.parent.who === who && l.parent.company === company), total = Math.round(Math.min(want, aDay * sessions * USUAL_SHARES[company]!));
    if (old?.parent.way === way || total < 1) return;
    if (old) now.live.splice(now.live.indexOf(old), 1);
    now.live.push({ done: 0, parent: freeze({ id: now.next++, who, company, way, why, style, total, began: now.at, sessions, ...(limit === undefined ? {} : { limit: Math.round(limit) }) }) });
  }

  private length(draws: Stream, [least, most]: readonly [number, number]): number { return least + draws.below(most - least + 1); }
  /** So many companies, each as likely as its weight says, and none twice. */
  private choose(draws: Stream, count: number, weigh: (company: number) => number): number[] {
    const weights = COMPANIES.map((_, i) => Math.max(0, weigh(i))), out: number[] = [];
    for (let n = 0; n < count; n++) {
      let at = draws.next() * weights.reduce((a, b) => a + b, 0), i = 0;
      while (i < weights.length - 1 && at >= weights[i]!) at -= weights[i++]!;
      out.push(i);
      weights[i] = 0;
    }
    return out;
  }
  private price(at: number, company: number): number { return this.world.worth(company, at - 1, 'closes'); }
  /** How far a cause has gone over the last so many sessions, in its usual moves over so long. */
  private recent(at: number, cause: number, sessions: number): number {
    let sum = 0;
    for (let p = Math.max(0, at - sessions); p < at; p++) { const s = this.world.session(p); sum += s.night.causes[cause]! + s.causes[cause]!; }
    return sum / Math.sqrt(sessions);
  }
  /** How far a company has run over the last so many sessions, beyond what all of them did, in its usual moves over so long. */
  private ran(at: number, company: number, sessions: number): number {
    const from = this.world.session(Math.max(0, at - 1 - sessions)).closes, to = this.world.session(at - 1).closes;
    return (to[company]! - from[company]!) / (COMPANIES[company]!.volatility * Math.sqrt(sessions));
  }
  /** Where a company closed against its average over the last so many sessions, in its usual moves over half as long. */
  private against(at: number, company: number, sessions: number): number {
    const from = Math.max(0, at - sessions);
    let sum = 0;
    for (let p = from; p < at; p++) sum += this.world.session(p).closes[company]!;
    return (this.world.session(at - 1).closes[company]! - sum / (at - from)) / (COMPANIES[company]!.volatility * Math.sqrt(sessions / 3));
  }
}

/** The round price nearest to one, the way people say prices: 1,350 and not 1,347.35. Roughly half a percent apart. */
export function roundNear(px: number): Paise {
  const step = roundStep(px);
  return Math.max(step, Math.round(px / step) * step);
}
/** How far apart round prices are around a price, in paise: 1, 2 or 5 and noughts, near half a percent of it. */
export function roundStep(px: number): Paise {
  let step = 1;
  while (step * 10 <= px * WORLD.round) step *= 10;
  return step * 5 <= px * WORLD.round ? step * 5 : step * 2 <= px * WORLD.round ? step * 2 : step;
}

/** What an institution is called: its kind, and a number when there are others. No real firm is meant. */
export const nameOf = (who: number): { kind: HouseKind; number: number } => { const { kind } = INSTITUTIONS[who]!; return { kind, number: INSTITUTIONS.slice(0, who + 1).filter((x) => x.kind === kind).length }; };
