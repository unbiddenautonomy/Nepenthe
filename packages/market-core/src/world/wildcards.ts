import { MINUTE } from '../bars.ts';
import type { Day } from '../calendar.ts';
import { NEWS } from '../news/settings.ts';
import { stream, type Stream } from '../random.ts';
import { COMPANIES, HOURS } from '../rulebook.ts';
import type { Tick, Way } from '../units.ts';
import { causeAt } from './causes.ts';
import { pushed, type Event } from './fixtures.ts';
import { pick } from './season.ts';
import { DECK } from './settings.ts';

/**
 * Something rare that happens to a session: an order far too large by mistake, news from outside that nobody saw coming, a block that changes hands at the
 * open, a rumour that is denied twenty minutes later, short sellers who all have to buy before the close, a book that empties for a while, a rate decision on no
 * day for one, and a fright that stops the whole market.
 */
export type WildKind = 'mistake' | 'outside' | 'block' | 'hoax' | 'squeeze' | 'hole' | 'policy' | 'fright';
export interface Wild {
  readonly kind: WildKind;
  /** When it begins. */
  readonly tick: Tick;
  /** The company it happens to, by its place among the fifty, or -1 when it is all of them. */
  readonly company: number;
  readonly way: Way;
  /** How large it is, between the smallest of its kind at 0 and the largest at 1. */
  readonly size: number;
}

const USUAL_VOLATILITY = COMPANIES.reduce((sum, c) => sum + c.volatility, 0) / COMPANIES.length;
/** The ones that the wire tells of. */
const LINES: ReadonlySet<WildKind> = new Set<WildKind>(['outside', 'hoax', 'policy', 'fright']);
const KINDS = Object.keys(DECK.odds) as WildKind[];
const among = ([from, to]: readonly [number, number], draws: Stream): Tick => HOURS.opens + Math.round((from + (to - from) * draws.next()) * (HOURS.closes - HOURS.opens));

/** What a day draws from the deck, when it draws at all. A day that already has a rate decision or a budget draws nothing from outside. */
export function wildOn(seed: string, date: Day, called: boolean): Wild | undefined {
  const draws = stream(`${seed} ${date}`, 'wildcard'), comes = draws.next() < DECK.share, kind = KINDS[pick(draws, KINDS, (k) => DECK.odds[k])]!, tick = among(DECK.hours[kind], draws), way: Way = draws.next() < 0.5 ? 1 : -1, size = draws.next();
  const all = kind === 'outside' || kind === 'policy' || kind === 'fright', company = draws.below(COMPANIES.length);
  if (!comes || (all && called)) return undefined;
  return { kind, tick, company: all ? -1 : company, way: kind === 'squeeze' ? 1 : kind === 'fright' ? -1 : way, size };
}

/** Keeps what goes out on the wire apart from what the calendar tells that day, which cannot move. It happens a little later instead. */
export function clearOf(wild: Wild | undefined, known: readonly Event[]): Wild | undefined {
  if (!wild || !LINES.has(wild.kind)) return wild;
  const { gap } = NEWS.wire, lines = wild.kind === 'hoax' ? [0, DECK.denied] : [0], near = (tick: Tick) => known.some((e) => lines.some((by) => Math.abs(tick + by - e.tick) < gap));
  let { tick } = wild;
  while (near(tick)) tick += MINUTE;
  return { ...wild, tick };
}

const tenth = (x: number): number => Math.round(x * 10) / 10;
/** The line that a wildcard puts on the wire for everyone, when it has one. It jumps a cause, as the calendar's own events do. */
export function wildEvent(seed: string, date: Day, { kind, tick, way, size }: Wild, storm: number, tight: number): Event | undefined {
  const draws = stream(`${seed} ${date}`, 'wild line');
  if (kind === 'policy') {
    const { rate } = DECK, by = way * (rate.push[0] + (rate.push[1] - rate.push[0]) * size);
    return { kind, tick, company: -1, way: -way as Way, size: 2, wild: true, figures: [{ what: 'rate', expected: 0, actual: way * rate.points }], cause: { at: causeAt('rates'), by }, moves: pushed({ causes: [[causeAt('rates'), by]] }, storm, tight) };
  }
  if (kind === 'outside') {
    const { causes, push } = DECK.outside, { id, day, hurts } = causes[pick(draws, causes, (c) => c.share)]!, by = way * (push[0] + (push[1] - push[0]) * size);
    return { kind, tick, company: -1, way: (hurts ? -way : way) as Way, size: 2, wild: true, figures: [{ what: id, expected: 0, actual: tenth(100 * day * by) }], cause: { at: causeAt(id), by }, moves: pushed({ causes: [[causeAt(id), by]] }, storm, tight) };
  }
  // Everyone believes the worst for a while, and nothing is worth less for it.
  if (kind === 'fright') return { kind: 'outside', tick, company: -1, way, size: 2, wild: true, figures: [], fades: true, moves: COMPANIES.map(({ volatility }, company) => ({ company, by: -(DECK.fright[0] + (DECK.fright[1] - DECK.fright[0]) * size) * (0.5 / volatility + 0.5 / USUAL_VOLATILITY) / storm, linked: false })) };
  return undefined;
}
