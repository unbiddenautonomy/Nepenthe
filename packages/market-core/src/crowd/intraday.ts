import type { Order } from '../book.ts';
import { stream, type Stream } from '../random.ts';
import { SQUARE_OFF } from '../rulebook.ts';
import type { Tick, Way } from '../units.ts';
import { roundStep } from '../world/institutions.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

interface Trader { readonly owner: number; readonly phase: Tick; /** When the broker closes them out. */ readonly out: Tick; way: Way | 0; until: Tick; stop: Order | undefined; target: Order | undefined }

/**
 * People who trade for the day on borrowed money. They run after the price, protect themselves with a stop where everyone puts
 * one, under the day's low or just past a round number, and hope to sell at the next round number. Each stands for many small accounts.
 * So stops gather, and when the price reaches them they all go at once. Whoever is still in near the end is closed out by the broker.
 */
export class Intraday {
  private readonly traders: Trader[];
  private readonly desk: Desk;
  private readonly s: CrowdSettings['intraday'];
  private readonly draws: Stream;
  /** The middle a while ago and since, one for each look. */
  private readonly past: number[] = [];
  private low = Infinity;
  private high = 0;

  constructor(desk: Desk, settings: CrowdSettings, owners: number[]) {
    this.desk = desk;
    this.s = settings.intraday;
    this.draws = stream(desk.seed, 'intraday', desk.ticker);
    this.traders = owners.map((owner) => ({ owner, phase: this.draws.below(this.s.every), out: SQUARE_OFF + this.draws.below(this.s.closesOver), way: 0, until: 0, stop: undefined, target: undefined }));
  }

  act(tick: Tick): void {
    const { s, desk, draws } = this, { last } = desk.book;
    if (last < this.low) this.low = last;
    if (last > this.high) this.high = last;
    if (tick % s.every === 0) { this.past.push(desk.middle()); if (this.past.length > s.looks) this.past.shift(); }
    for (const t of this.traders) {
      if ((tick + t.phase) % s.every !== 0) continue;
      // The same draws are spent whether or not they are used.
      const comes = draws.next() < s.chance, luck = draws.next(), size = draws.exponential() * s.size, place = draws.next(), patience = draws.next();
      if (t.way !== 0) this.mind(t, tick);
      else if (comes && tick < SQUARE_OFF - s.lastIn) this.enter(t, tick, luck, size, place, patience);
    }
  }

  private enter(t: Trader, tick: Tick, luck: number, size: number, place: number, patience: number): void {
    const { s, desk } = this, run = (desk.middle() - (this.past[0] ?? desk.middle())) / (s.stretch * desk.unit), way: Way = luck < 0.5 + s.herd * Math.max(-1, Math.min(1, run)) ? 1 : -1;
    if (desk.market(t.owner, way, desk.shares(size)).filled < 1) return;
    t.way = way;
    t.until = tick + Math.round(s.holds[0] + (s.holds[1] - s.holds[0]) * patience);
    const from = desk.book.last, near = s.stopAway[0] * desk.unit, far = s.stopAway[1] * desk.unit, step = roundStep(from), past = (1 + Math.floor(3 * place)) * desk.book.tick;
    // The places everyone knows: past the day's worst price, or past a round number. Whoever finds neither near gives it a little room.
    const round = (way === 1 ? Math.floor((from - near) / step) : Math.ceil((from + near) / step)) * step, edge = way === 1 ? this.low : this.high, fits = (px: number) => (from - px) * way >= near && (from - px) * way <= far;
    const at = fits(edge) && (place < s.atEdge || !fits(round)) ? edge : fits(round) ? round : from - way * (near + (far - near) * patience);
    t.stop = desk.stop(t.owner, way === 1 ? -1 : 1, Math.abs(desk.holding(t.owner)), at - way * past);
    // Many name a round price to get out at, and the others just some way off.
    const goal = from + way * Math.max(near, (from - at) * way * s.hopes), named = patience < s.atRound ? (way === 1 ? Math.ceil(goal / step) : Math.floor(goal / step)) * step : goal;
    t.target = desk.limit(t.owner, way === 1 ? -1 : 1, Math.abs(desk.holding(t.owner)), named);
  }

  private mind(t: Trader, tick: Tick): void {
    const { desk } = this, { book } = desk, held = desk.holding(t.owner), stop = t.stop;
    // The stop shrinks with what is left to protect.
    if (held !== 0 && tick < t.out && tick < t.until && stop?.state === 'waiting') { if (stop.qty !== Math.abs(held)) book.replace(stop, Math.abs(held)); return; }
    if (stop) book.cancel(stop);
    if (t.target) book.cancel(t.target);
    if (held !== 0) desk.market(t.owner, held > 0 ? -1 : 1, Math.abs(held));
    if (desk.holding(t.owner) === 0) { t.way = 0; t.stop = undefined; t.target = undefined; }
  }

  /** Trading stops before the broker came, as in a halt for the day. What is held goes into the auction. */
  leaveAll(): void {
    for (const t of this.traders) {
      const held = this.desk.holding(t.owner);
      if (t.stop) this.desk.book.cancel(t.stop);
      if (t.target) this.desk.book.cancel(t.target);
      if (held !== 0) this.desk.market(t.owner, held > 0 ? -1 : 1, Math.abs(held));
    }
  }
}
