import type { TickerCrowd } from '../crowd/index.ts';
import type { DaySettings, Flag, Headline, RumourInput, StorySource, System } from '../public.ts';
import { stream } from '../random.ts';
import { TICKERS, type Tick, type Way } from '../units.ts';
import { schedule, type Line } from './schedule.ts';
import { NEWS } from './settings.ts';
import type { Shock } from './shock.ts';

/** Visitors' headlines are numbered from here, by their input's number. */
export const VISITOR_HEADLINES = 1000;

interface Landing { tick: Tick; ticker: number; shock: Shock; /** What the share is truly worth now moves by this. */ truth: number; flag: Omit<Flag, 'tick'> }

/** Prints the day's lines, turns each into shocks, and keeps the record of every source. */
export class News {
  readonly headlines: Headline[] = [];
  readonly flags: Flag[] = [];
  readonly lines: Line[];
  private next = 0;
  private landings: Landing[] = [];
  private readonly lastLanding = TICKERS.map(() => -Infinity);
  private readonly record: Record<StorySource, { right: number; settled: number }> = { notices: { right: 0, settled: 0 }, wire: { right: 0, settled: 0 }, talk: { right: 0, settled: 0 } };
  /** What the crowd made of each story's first report. */
  private readonly told = new Map<number, { trust: number; learned: boolean }>();
  private readonly day: DaySettings;
  private readonly crowds: TickerCrowd[];

  constructor(day: DaySettings, crowds: TickerCrowd[], leaveOut: (h: Headline) => boolean) {
    this.day = day;
    this.crowds = crowds;
    this.lines = schedule(day).filter((l) => !leaveOut(this.asHeadline(l)));
    for (const l of this.lines) if (l.early && l.way !== 0) crowds[l.ticker]?.expect({ ...l.early, way: l.way, until: l.tick });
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
    const heard = (input.credibility / 100) * (NEWS.staleCounts + (1 - NEWS.staleCounts) * input.novelty / 100) * NEWS.visitorSize * (all ? NEWS.wholeHouse : 1);
    const strength = heard * Math.abs(input.score) / 100 * Math.min(1, input.confidence / NEWS.sureEnough), unsure = 1 - input.confidence / 100;
    // A headline nobody can read still makes a stir, with no direction to it.
    const stir = Math.min(1, heard * Math.max(Math.abs(input.score) / 100, unsure));
    if (stir === 0) return;
    const shock = { key: `visitor ${id}`, topic: `visitor ${id}`, way, stir, doubt: NEWS.hearing.doubt + NEWS.hearing.extraDoubt * unsure, fades: true };
    TICKERS.forEach((t, i) => { if (all || t.id === input.ticker) this.send(VISITOR_HEADLINES + id, i, shock, way * strength, 0, input.score, tick, !all); });
  }

  act(tick: Tick): void {
    while (this.next < this.lines.length && this.lines[this.next]!.tick === tick) this.print(this.lines[this.next++]!);
    if (!this.landings.length) return;
    const due = this.landings.filter((l) => l.tick <= tick);
    if (!due.length) return;
    this.landings = this.landings.filter((l) => l.tick > tick);
    for (const { ticker, shock, truth, flag } of due) {
      if (truth !== 0) this.crowds[ticker]?.value.learn(truth);
      this.crowds[ticker]?.shock(shock, tick);
      this.flags.push({ ...flag, tick });
    }
  }

  private asHeadline(l: Line): Headline {
    return { id: l.id, tick: l.tick, ticker: TICKERS[l.ticker]!.id, kind: l.kind, source: l.source, ...(l.story ? { story: l.story.id } : {}), score: l.score, size: l.size };
  }

  private print(l: Line): void {
    this.headlines.push(this.asHeadline(l));
    const { story, way, size } = l, { doubt, settledDoubt } = NEWS.hearing;
    if (l.kind === 'neutral' || way === 0) return;
    if (!story) {
      const strength = size * NEWS.mill.credibility * Math.abs(l.score) / 100;
      this.send(l.id, l.ticker, { key: `line ${l.id}`, topic: `line ${l.id}`, way, stir: Math.min(1, strength), doubt, fades: true }, way * strength, 0, l.score, l.tick, true);
      return;
    }
    const source = story.source, told = this.told.get(story.id) ?? { trust: this.trust(source), learned: false };
    this.told.set(story.id, told);
    const shock = { key: `line ${l.id}`, topic: `story ${story.id}`, way, fades: false };
    // Worth moves with the first line anyone sees of a true story.
    const truth = story.true && !told.learned ? story.way * size : 0;
    told.learned = true;
    if (l.kind === 'report') this.send(l.id, l.ticker, { ...shock, stir: Math.min(1, size * told.trust), doubt }, way * size * told.trust, truth, l.score, l.tick, true);
    else if (l.kind === 'development') this.send(l.id, l.ticker, { ...shock, stir: Math.min(1, size * told.trust) / 3, doubt }, way * size * told.trust, truth, l.score, l.tick, true);
    else {
      const right = l.kind === 'confirm', swing = size * (right ? 1 - told.trust : told.trust);
      this.record[source].settled++;
      if (right) this.record[source].right++;
      this.send(l.id, l.ticker, { ...shock, stir: Math.min(1, Math.max(0.2, swing)), doubt: right ? settledDoubt : 0 }, right ? way * size : 0, truth, l.score, l.tick, true);
    }
  }

  /** Queues a shock for its ticker, and smaller ones for the rooms it touches. `strength` carries the direction. */
  private send(headline: number, ticker: number, shock: Omit<Shock, 'belief'>, strength: number, truth: number, score: number, tick: Tick, spreads: boolean): void {
    const { move, moveLimit, apart } = NEWS;
    const queue = (at: number, share: number, wanted: Tick, linked: boolean) => {
      const scale = move * TICKERS[at]!.volatility * share, landing = Math.max(wanted, this.lastLanding[at]! + apart);
      this.lastLanding[at] = landing;
      this.landings.push({
        tick: landing, ticker: at, truth: truth * scale,
        shock: { ...shock, belief: Math.max(-moveLimit, Math.min(moveLimit, strength * scale)), way: shock.way * Math.sign(share) as Way | 0, stir: shock.stir * Math.abs(share) },
        flag: { headline, ticker: TICKERS[at]!.id, score: Math.round(score * share), linked },
      });
    };
    queue(ticker, 1, tick, false);
    if (!spreads || (this.day.off as System[] | undefined)?.includes('links')) return;
    const draws = stream(this.day.seed, 'links', shock.key), [soon, late] = NEWS.linkDelay as [number, number];
    for (const link of NEWS.links) if (link.from === TICKERS[ticker]!.id)
      queue(TICKERS.findIndex((t) => t.id === link.to), link.share, tick + soon + draws.below(late - soon + 1), true);
  }
}
