import type { EarlyTrade } from '../crowd/early.ts';
import type { DaySettings, Flag, Headline, RumourInput, StorySource } from '../public.ts';
import { stream } from '../random.ts';
import type { Tick, Ticker, Way } from '../units.ts';
import type { Event } from '../world/fixtures.ts';
import type { Wild } from '../world/wildcards.ts';
import { schedule, stage, type Line } from './schedule.ts';
import { NEWS } from './settings.ts';
import type { Shock } from './shock.ts';

/** Visitors' headlines are numbered from here, by their input's number. */
export const VISITOR_HEADLINES = 1000;

/** What the news needs to know of a company. */
export interface Named { readonly id: Ticker; readonly industry: string; readonly weight: number; /** One day's usual movement, as a fraction. */ readonly volatility: number }

/** One company's side of the news. */
export interface Hearer {
  /** Someone will know a line before it prints. */
  expect(trade: EarlyTrade): void;
  forget(line: number): void;
  /** News lands. `truth` is how far it moves what the share is worth, as a logarithm. */
  hear(shock: Shock, truth: number, tick: Tick): void;
}
/** The parts of a day's settings that decide its news. */
export type Wire = Pick<DaySettings, 'date' | 'wire' | 'off' | 'script'>;

interface Landing { tick: Tick; ticker: number; shock: Shock; /** What the share is truly worth now moves by this. */ truth: number; /** The calendar knew of it. */ fixed: boolean; /** None when nothing was printed. */ flag?: Omit<Flag, 'tick'> }

const peers = new WeakMap<readonly Named[], number[][]>();
/** For each company of a list, the largest others in its industry, which its news also reaches. Worked out once for a list. */
function peersIn(listed: readonly Named[]): number[][] {
  let found = peers.get(listed);
  if (!found) {
    found = listed.map(({ industry }, at) => listed.flatMap((l, i) => (l.industry === industry && i !== at ? [i] : [])).sort((a, b) => listed[b]!.weight - listed[a]!.weight || a - b).slice(0, NEWS.links));
    peers.set(listed, found);
  }
  return found;
}

/** Prints the day's lines, turns each into shocks, and keeps the record of every source. */
export class News {
  readonly headlines: Headline[] = [];
  readonly flags: Flag[] = [];
  /** All the wire will print, printed or not. */
  lines: Line[];
  private next = 0;
  private landings: Landing[] = [];
  private readonly lastLanding: Tick[];
  private readonly record: Record<StorySource, { right: number; settled: number }> = { notices: { right: 0, settled: 0 }, wire: { right: 0, settled: 0 }, talk: { right: 0, settled: 0 } };
  /** What the crowd made of each story's first report. */
  private readonly told = new Map<number, { trust: number; learned: boolean }>();
  private readonly seed: string;
  private readonly links: boolean;
  private readonly listed: readonly Named[];
  private readonly crowds: readonly Hearer[];
  /** How far true news has moved each company so far, as a logarithm: what the calendar held, and the stories. */
  readonly moved: { readonly fixtures: number[]; readonly stories: number[] };

  constructor(day: Wire, seed: string, listed: readonly Named[], crowds: readonly Hearer[], events: readonly Event[] = [], wild?: Pick<Wild, 'kind' | 'company' | 'tick' | 'way'>) {
    this.seed = seed;
    this.links = !day.off?.includes('links');
    this.listed = listed;
    this.crowds = crowds;
    this.lastLanding = listed.map(() => -Infinity);
    this.moved = { fixtures: listed.map(() => 0), stories: listed.map(() => 0) };
    this.lines = stage(schedule(day, seed, listed.length, events, wild?.kind === 'hoax' ? wild : undefined), day.script ?? [], (id) => { const i = listed.findIndex((l) => l.id === id); if (i < 0) throw new RangeError(`There is no company ${id}`); return i; });
    for (const l of this.lines) if (l.early && l.way !== 0) crowds[l.ticker]?.expect({ ...l.early, line: l.id, way: l.way, until: l.tick });
  }

  /** The lines a choice picks out, and the first tick on which any of them does anything. */
  find(which: (h: Headline) => boolean): { ids: Set<number>; from: Tick } {
    const found = this.lines.filter((l) => which(this.asHeadline(l)));
    return { ids: new Set(found.map((l) => l.id)), from: Math.min(Infinity, ...found.map((l) => Math.min(l.tick, l.early?.from ?? Infinity))) };
  }

  /** Takes lines out of the day before any of them has done anything. */
  leaveOut(ids: ReadonlySet<number>): void {
    for (const l of this.lines) if (ids.has(l.id)) this.crowds[l.ticker]?.forget(l.id);
    this.lines = this.lines.filter((l) => !ids.has(l.id));
  }

  /** How far the crowd believes a source, from 0 to 1: its long-run record, moved by how it has done today. */
  trust(source: StorySource): number {
    const { right, settled } = this.record[source], n = NEWS.trustMemory;
    return (NEWS.sources[source].record * n + right) / (n + settled);
  }

  /** The visitor's headline, as read on their device. */
  rumour(id: number, input: RumourInput, tick: Tick): void {
    const all = input.ticker === '*', way = Math.sign(input.score) as Way | 0;
    this.headlines.push({ id: VISITOR_HEADLINES + id, tick, ticker: input.ticker, kind: 'rumour', source: 'visitor', score: input.score, size: NEWS.visitorSize });
    const heard = (input.credibility / 100) * (NEWS.staleCounts + (1 - NEWS.staleCounts) * input.novelty / 100) * NEWS.visitorSize * (all ? NEWS.wholeMarket : 1);
    const strength = heard * Math.abs(input.score) / 100 * Math.min(1, input.confidence / NEWS.sureEnough), unsure = 1 - input.confidence / 100;
    // A headline nobody can read still makes a stir, with no direction to it.
    const stir = Math.min(1, heard * Math.max(Math.abs(input.score) / 100, unsure));
    if (stir === 0) return;
    const shock = { key: `visitor ${id}`, topic: `visitor ${id}`, way, stir, doubt: NEWS.hearing.doubt + NEWS.hearing.extraDoubt * unsure, fades: true };
    this.listed.forEach((t, i) => { if (all || t.id === input.ticker) this.send(VISITOR_HEADLINES + id, i, shock, way * strength, 0, input.score, tick, !all); });
  }

  /** The next tick on which anything prints or lands. */
  due(): Tick { return Math.min(this.lines[this.next]?.tick ?? Infinity, ...this.landings.map((l) => l.tick)); }

  act(tick: Tick): void {
    while (this.next < this.lines.length && this.lines[this.next]!.tick === tick) this.print(this.lines[this.next++]!);
    if (!this.landings.length) return;
    const due = this.landings.filter((l) => l.tick <= tick);
    if (!due.length) return;
    this.landings = this.landings.filter((l) => l.tick > tick);
    for (const { ticker, shock, truth, flag, fixed } of due) {
      this.crowds[ticker]?.hear(shock, truth, tick);
      this.moved[fixed ? 'fixtures' : 'stories'][ticker]! += truth;
      if (flag) this.flags.push({ ...flag, tick });
    }
  }

  private asHeadline(l: Line): Headline {
    const { figures, industries } = l.event ?? {};
    return { id: l.id, tick: l.tick, ticker: this.listed[l.ticker]?.id ?? '*', kind: l.kind, source: l.source, ...(l.story ? { story: l.story.id } : {}), score: l.score, size: l.size, ...(figures?.length ? { figures } : {}), ...(industries ? { industries } : {}) };
  }

  private print(l: Line): void {
    if (!l.quiet) this.headlines.push(this.asHeadline(l));
    const { story, way, size } = l, { doubt, settledDoubt } = NEWS.hearing;
    if (l.event) { this.tell(l, l.event); return; }
    if (l.kind === 'neutral' || way === 0) return;
    if (!story) {
      const strength = size * NEWS.mill.credibility * Math.abs(l.score) / 100;
      this.send(l.id, l.ticker, { key: `line ${l.id}`, topic: `line ${l.id}`, way, stir: Math.min(1, strength), doubt, pace: NEWS.hearing.pace.talk, fades: true }, way * strength, 0, l.score, l.tick, true);
      return;
    }
    const source = story.source, told = this.told.get(story.id) ?? { trust: this.trust(source), learned: false };
    this.told.set(story.id, told);
    const talk = source === 'talk' && l.kind !== 'confirm' && l.kind !== 'deny', shock = { key: `line ${l.id}`, topic: `story ${story.id}`, way, fades: false, ...(talk ? { pace: NEWS.hearing.pace.talk, excites: NEWS.excites.share } : {}), ...(source === 'notices' ? { drifts: NEWS.drifts } : {}) };
    // Worth moves with the first line anyone sees of a true story.
    const truth = story.true && !told.learned ? story.way * size : 0;
    told.learned = true;
    if (l.kind === 'report' || l.kind === 'result') this.send(l.id, l.ticker, { ...shock, stir: Math.min(1, size * told.trust), doubt }, way * size * told.trust, truth, l.score, l.tick, true);
    else if (l.kind === 'development') this.send(l.id, l.ticker, { ...shock, stir: Math.min(1, size * told.trust) / 3, doubt }, way * size * told.trust, truth, l.score, l.tick, true);
    else {
      const right = l.kind === 'confirm', swing = size * (right ? 1 - told.trust : told.trust);
      this.record[source].settled++;
      if (right) this.record[source].right++;
      this.send(l.id, l.ticker, { ...shock, stir: Math.min(1, Math.max(0.2, swing)), doubt: right ? settledDoubt : 0 }, right ? way * size : 0, truth, l.score, l.tick, true);
    }
  }

  /** What the calendar held reaches every company it moves at once, and the others of a company's industry a moment later. Everyone believes it, and nobody agrees what it is worth. */
  private tell(l: Line, { moves, fades: wears }: Event): void {
    const fades = wears === true;
    const draws = stream(this.seed, 'links', `line ${l.id}`), [soon, late] = NEWS.linkDelay as [number, number];
    for (const { company, by, linked } of moves) {
      const wanted = linked ? l.tick + soon + draws.below(late - soon + 1) : l.tick, at = this.listed[company];
      if (!at || (linked && !this.links)) continue;
      const truth = by * at.volatility, landing = Math.max(wanted, linked ? this.lastLanding[company]! + NEWS.apart : wanted), stir = Math.min(1, Math.abs(by));
      this.lastLanding[company] = Math.max(this.lastLanding[company]!, landing);
      this.landings.push({
        tick: landing, ticker: company, truth: fades ? 0 : truth, fixed: true, shock: { key: `line ${l.id}`, topic: `story ${l.story!.id}`, belief: truth, way: Math.sign(by) as Way, stir, doubt: NEWS.hearing.doubt, fades, ...(fades ? { pace: NEWS.hearing.pace.fright } : {}) },
        ...(Math.abs(by) < NEWS.noticed ? {} : { flag: { headline: l.id, ticker: at.id, score: Math.round(100 * Math.max(-1, Math.min(1, by / 2))), linked } }),
      });
    }
  }

  /** Queues a shock for its company, and smaller ones for the largest others in its industry. `strength` carries the direction. */
  private send(headline: number, ticker: number, shock: Omit<Shock, 'belief'>, strength: number, truth: number, score: number, tick: Tick, spreads: boolean): void {
    const { move, moveLimit, apart } = NEWS;
    const queue = (at: number, share: number, wanted: Tick, linked: boolean) => {
      const { id, volatility } = this.listed[at]!, scale = move * volatility * share, limit = moveLimit * volatility, landing = Math.max(wanted, this.lastLanding[at]! + apart);
      this.lastLanding[at] = landing;
      this.landings.push({
        tick: landing, ticker: at, truth: truth * scale, fixed: false,
        shock: { ...shock, belief: Math.max(-limit, Math.min(limit, strength * scale)), way: shock.way * Math.sign(share) as Way | 0, stir: shock.stir * Math.abs(share) },
        ...(this.lines.some((l) => l.id === headline && l.quiet) ? {} : { flag: { headline, ticker: id, score: Math.round(score * share), linked } }),
      });
    };
    queue(ticker, 1, tick, false);
    if (!spreads || !this.links) return;
    const draws = stream(this.seed, 'links', shock.key), [soon, late] = NEWS.linkDelay as [number, number];
    for (const peer of peersIn(this.listed)[ticker]!) queue(peer, NEWS.link, tick + soon + draws.below(late - soon + 1), true);
  }
}
