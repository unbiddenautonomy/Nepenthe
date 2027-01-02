import type { Order } from '../book.ts';
import type { Phase, Taking } from '../exchange.ts';
import { stream, type Stream } from '../random.ts';
import { HOURS } from '../rulebook.ts';
import type { Tick } from '../units.ts';
import type { Program } from '../world/institutions.ts';
import { tradeBy } from '../world/hours.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

/** One large order as it stands today. */
export interface Work {
  readonly program: Program;
  readonly owner: number;
  /** When it starts and means to be done. These are settled before the open, like the order itself. */
  readonly from: Tick; readonly until: Tick;
  /** How it is worked is left to chance, and nothing of the order itself is. */
  readonly draws: Stream;
  /** Shares from parts that have ended. */
  ended: number;
  live: Order[];
  next: Tick;
}
/** Shares it has so far today. */
export const doneBy = (w: Work): number => w.live.reduce((sum, o) => sum + o.filled, w.ended);

/** The hands of the institutions in one company. Each large order goes out in small parts, so that the book sees no more of it than it must. */
export class Hands {
  readonly works: readonly Work[];
  private readonly desk: Desk;
  private readonly s: CrowdSettings['hands'];

  /** `ownerOf` gives the number an institution trades under. */
  constructor(desk: Desk, settings: CrowdSettings, programs: readonly Program[], ownerOf: (who: number) => number) {
    this.desk = desk;
    this.s = settings.hands;
    this.works = programs.map((program) => {
      // A larger order is given more of the day, as well as more of what trades in it.
      const s = this.s, first = HOURS.opens + s.starts, room = HOURS.closes - s.ends - first, takes = Math.round(room * Math.max(s.shortest, Math.min(1, Math.sqrt(program.today / desk.shares(settings.usualShares) / s.whole))));
      const from = first + Math.floor((room - takes) * stream(desk.seed, 'hours', program.id).next());
      return { program, owner: ownerOf(program.who), from, until: from + takes, draws: stream(desk.seed, 'hands', program.id), ended: 0, live: [], next: 0 };
    });
    this.enter(0, 'pre-open');
  }

  /** The exchange has moved to another phase, so nothing waits in the book from the one before. */
  enter(tick: Tick, phase: Phase): void {
    const { within, opens } = this.s.auctions;
    for (const w of this.works) {
      const wait = w.draws.below(within), joins = w.draws.next() < opens;
      this.pull(w);
      w.next = phase === 'trading' ? tick : phase === 'closing' || (phase === 'pre-open' && joins) ? tick + 1 + wait : Infinity;
    }
  }

  act(tick: Tick, phase: Phase, taking: Taking): void {
    for (const w of this.works) {
      if (tick < w.next) continue;
      if (phase === 'trading') { if (w.program.style !== 'close') this.work(w, tick); }
      else if (taking === 'all') this.auction(w, phase === 'closing');
    }
  }

  private work(w: Work, tick: Tick): void {
    const { program: p, draws } = w, { s, desk } = this, { book } = desk, { way, limit } = p;
    if (tick < w.from) { w.next = w.from; return; }
    w.next = tick + s.every[0] + draws.below(s.every[1] - s.every[0]);
    // The same draws are spent whatever is done with them.
    const passive = draws.next() < s.waits, size = 0.5 + draws.next(), behind = book.best(way === 1 ? -1 : 1);
    if (p.style === 'level' && limit !== undefined && behind && (behind - limit) * way > 0) { this.hold(w, limit); return; }
    this.pull(w);
    const left = p.today - w.ended, due = Math.round(p.today * Math.min(1, (tradeBy(tick) - tradeBy(w.from)) / (tradeBy(w.until) - tradeBy(w.from)))) - w.ended, steps = (w.until - w.from) / ((s.every[0] + s.every[1]) / 2);
    if (left <= 0) { w.next = Infinity; return; }
    if (p.style === 'steady') {
      const part = Math.min(left, due, Math.ceil(size * p.today / steps * s.most));
      if (part < desk.shares(s.least) && tick < w.until) return;
      if (part > 0) this.send(w, part, passive ? 'waits' : 'takes');
      return;
    }
    // Patient hands show a little at the best price, and take only what they have fallen too far behind with.
    const late = due - p.today * s.slack;
    if (late > 0) this.send(w, Math.min(left, Math.ceil(late / 2)), 'takes');
    if (p.today > w.ended + this.waiting(w)) this.send(w, Math.min(p.today - w.ended - this.waiting(w), Math.max(desk.shares(s.least), Math.ceil(p.today * s.slack))), 'hides');
  }

  /** A part of it: at the best price on its own side, or whatever the other side asks. It is never worse than the limit. */
  private send(w: Work, qty: number, how: 'waits' | 'takes' | 'hides'): void {
    const { desk } = this, { book } = desk, { way, limit, id } = w.program, own = book.best(way), across = book.best(way === 1 ? -1 : 1);
    if (!own || !across || qty < 1) return;
    const worst = (px: number) => (limit === undefined ? px : way === 1 ? Math.min(px, limit) : Math.max(px, limit));
    if (how === 'takes') { if (worst(across) === across) this.keep(w, limit === undefined ? desk.market(w.owner, way, qty, id) : desk.limit(w.owner, way, qty, limit, { now: true, plan: id })); return; }
    this.keep(w, desk.limit(w.owner, way, qty, worst(own), { plan: id, ...(how === 'hides' ? { shows: Math.max(1, Math.min(qty, Math.round(qty * this.s.shows * (0.7 + 0.6 * w.draws.next())))) } : {}) }));
  }

  /** Waits at its price with all of it, and shows only the front. This is what a level that holds is made of. */
  private hold(w: Work, limit: number): void {
    const { program: p, draws } = w, resting = w.live[0];
    if (resting?.state === 'resting' && resting.px === limit) return;
    this.pull(w);
    const left = p.today - w.ended;
    if (left < 1) { w.next = Infinity; return; }
    this.keep(w, this.desk.limit(w.owner, p.way, left, limit, { plan: p.id, shows: Math.max(1, Math.min(left, Math.round(left * this.s.front * (0.7 + 0.6 * draws.next())))) }));
  }

  /** Some send a part of the day's order into the opening auction. Index funds send all of theirs into the closing one, and so does whoever is late. */
  private auction(w: Work, closing: boolean): void {
    const { program: p } = w, left = p.today - w.ended, qty = closing ? left : Math.min(left, Math.round(p.today * this.s.auctions.part));
    w.next = Infinity;
    if (qty < 1 || p.style === 'level' || (p.style === 'close' && !closing)) return;
    this.keep(w, p.limit === undefined ? this.desk.market(w.owner, p.way, qty, p.id) : this.desk.limit(w.owner, p.way, qty, p.limit, { plan: p.id }));
  }

  private keep(w: Work, order: Order | undefined): void { if (order) w.live.push(order); }
  private waiting(w: Work): number { return w.live.reduce((sum, o) => sum + (o.state === 'resting' ? o.qty : 0), 0); }
  private pull(w: Work): void {
    for (const o of w.live) { this.desk.book.cancel(o); w.ended += o.filled; }
    w.live.length = 0;
  }
}
