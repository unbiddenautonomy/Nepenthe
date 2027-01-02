import { minuteOf } from '../bars.ts';
import type { Order } from '../book.ts';
import { exp } from '../maths.ts';
import { NEWS } from '../news/settings.ts';
import { stream, type Stream } from '../random.ts';
import type { Tick, Way } from '../units.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

/** Noise traders buy and sell for reasons of their own. Every tick spends the same draws whether or not one trades. */
export class Noise {
  private readonly draws: Stream;
  private waiting: { order: Order; until: Tick }[] = [];
  /** Which way people lean for now, as a share of them. Small orders come in runs, because one person sends several. */
  private mood = 0;
  private bursts: { draws: Stream; until: Tick; stir: number; way: Way | 0 }[] = [];
  private readonly desk: Desk;
  private readonly s: CrowdSettings['noise'];
  private readonly owners: number[];

  constructor(desk: Desk, settings: CrowdSettings, owners: number[]) {
    this.desk = desk;
    this.s = settings.noise;
    this.owners = owners;
    this.draws = stream(desk.seed, 'noise', desk.ticker);
  }

  /** News brings a rush of orders, drawn from the shock's own stream so the usual ones stay as they were. */
  stir(draws: Stream, tick: Tick, stir: number, way: Way | 0): void { this.bursts.push({ draws, until: tick + NEWS.burst.lasts, stir, way }); }

  act(tick: Tick): void {
    this.expire(tick);
    const { s, desk, draws } = this, bids = desk.book.weight(1, s.looksAt), asks = desk.book.weight(-1, s.looksAt), busy = desk.hours.trade[minuteOf(tick)]!;
    this.mood += s.mood.spread * Math.sqrt(2 / s.mood.lasts) * draws.normal() - this.mood / s.mood.lasts;
    const leans = this.mood + (bids + asks > 0 ? s.heeds * (bids - asks) / (bids + asks) : 0);
    // A busy hour brings more orders, and larger ones.
    const rate = Math.min(1, s.rate * Math.sqrt(busy));
    this.maybe(draws, rate, 0.5 + leans, tick, s.rate * busy / rate);
    if (!this.bursts.length) return;
    this.bursts = this.bursts.filter((b) => b.until > tick);
    for (const b of this.bursts) for (let i = 0; i < NEWS.burst.slots; i++) this.maybe(b.draws, this.s.rate * b.stir, 0.5 + NEWS.burst.lean * b.way * b.stir, tick);
  }

  /** Orders for an auction, `times` the usual size. Limits go either side of the price the auction expects. */
  gather(tick: Tick, times: number, limitsOnly: boolean): void {
    this.expire(tick);
    const { s, desk, draws } = this, comes = draws.next() < s.rate, way = draws.next() < 0.5 ? 1 : -1, resting = draws.next() < s.limitShare || limitsOnly;
    const owner = this.owners[draws.below(this.owners.length)]!, off = (2 * draws.next() - 1) * s.behind * desk.unit, qty = desk.shares(draws.exponential() * s.size * times);
    if (!comes) return;
    if (!resting) desk.market(owner, way, qty);
    else this.wait(desk.limit(owner, way, qty, desk.book.indicative().px + off), tick + 1000);
  }

  private wait(order: Order | undefined, until: Tick): void { if (order?.state === 'resting') this.waiting.push({ order, until }); }

  private expire(tick: Tick): void {
    if (!this.waiting.length || this.waiting[0]!.until > tick) return;
    for (const w of this.waiting) if (w.until <= tick) this.desk.book.cancel(w.order);
    this.waiting = this.waiting.filter((w) => w.until > tick);
  }

  private maybe(draws: Stream, rate: number, buying: number, tick: Tick, times = 1): void {
    const { s, desk } = this;
    const comes = draws.next() < rate, way = draws.next() < buying ? 1 : -1, resting = draws.next() < s.limitShare;
    const owner = this.owners[draws.below(this.owners.length)]!, behind = draws.next() * s.behind * desk.unit;
    const qty = desk.shares(Math.min(s.sizeLimit, draws.exponential() * s.size * exp(s.tail * draws.normal() - s.tail * s.tail / 2) * times));
    if (!comes) return;
    if (!resting) { desk.market(owner, way, qty); return; }
    const best = desk.book.best(way);
    if (best) this.wait(desk.limit(owner, way, qty, best - way * behind), tick + s.patience);
  }
}
