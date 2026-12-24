import { Book } from '../src/book.ts';
import { crowdSize, TickerCrowd } from '../src/crowd/index.ts';
import { limit, market, middle, type Desk } from '../src/crowd/desk.ts';
import { CROWD } from '../src/crowd/settings.ts';
import { Ledger } from '../src/ledger.ts';
import { normalCdf } from '../src/maths.ts';
import { stream } from '../src/random.ts';
import type { Order } from '../src/book.ts';
import type { Way } from '../src/units.ts';

/**
 * A stand-in for the desk's market, made to cost what the planned one will. It has fifty-two books with the crowd that
 * exists today, and a rough copy of the work each new kind of trader will do. Its prices mean nothing.
 * It goes when slice 3 makes the real one, and the page then times that instead.
 */
export const BOOKS = 52;
const SHARES = 50, STRIKES = 41 * 4;
const EXTRA = { programs: 24, pairs: 25, stops: 40 };

export class SpeedMarket {
  tick = 0;
  trades = 0;
  readonly books: Book[] = [];
  /** Four numbers a trade: tick, price, size and who arrived. Handed over in blocks, so a day of them never sits in objects. */
  readonly tape = new Int32Array(BOOKS * 4096);
  taped = 0;
  readonly bars = new Float64Array(BOOKS * 5);
  readonly options = new Float64Array(STRIKES * 2);
  private readonly crowds: TickerCrowd[] = [];
  private readonly desks: Desk[] = [];
  private readonly stops: Order[][] = [];
  private readonly draws = stream('speed', 'extra');
  private readonly first: number;

  constructor(seed = 'speed') {
    const size = crowdSize();
    this.first = 1 + size * BOOKS;
    const ledger = new Ledger(this.first + EXTRA.programs + EXTRA.pairs + 2, BOOKS);
    for (let i = 0; i < BOOKS; i++) {
      const book = new Book(10_000, (px, qty, taker, maker) => {
        const buyer = taker.way === 1 ? taker : maker, seller = buyer === taker ? maker : taker;
        ledger.trade(i, px, qty, buyer.owner, seller.owner);
        this.crowds[i]!.heard(taker.way, qty);
        const at = this.taped++ * 4 % this.tape.length, bar = i * 5;
        this.tape[at] = this.tick; this.tape[at + 1] = px; this.tape[at + 2] = qty; this.tape[at + 3] = taker.way * (i + 1);
        if (this.tick % 60 === 0 || this.bars[bar] === 0) { this.bars[bar] = px; this.bars[bar + 1] = px; this.bars[bar + 2] = px; }
        this.bars[bar + 1] = Math.max(this.bars[bar + 1]!, px); this.bars[bar + 2] = Math.min(this.bars[bar + 2]!, px);
        this.bars[bar + 3] = px; this.bars[bar + 4]! += qty;
        this.trades++;
      });
      // The busiest names swing less and the quietest more, as in the fifty.
      const desk = { book, seed, ticker: String(i), volatility: 0.7 + 0.6 * i / BOOKS, holding: (owner: number) => ledger.shares[i]![owner]! };
      this.books.push(book);
      this.desks.push(desk);
      this.crowds.push(new TickerCrowd(desk, 1 + i * size, CROWD));
      this.stops.push([]);
    }
  }

  get traders(): number { return this.first - 1 + EXTRA.programs + EXTRA.pairs + 2; }

  step(ticks: number): void {
    for (const end = this.tick + ticks; this.tick < end; this.tick++) {
      for (const c of this.crowds) c.act(this.tick);
      this.programs();
      this.arbitrage();
      this.pairs();
      this.refreshStops();
      this.dealer();
    }
  }

  /** Institutions feed large orders into five names each. */
  private programs(): void {
    for (let i = 0; i < EXTRA.programs; i++) if ((this.tick + i) % 10 === 0)
      market(this.desks[(i * 7 + this.tick / 10 * 11 | 0) % SHARES]!, this.first + i, i % 2 ? 1 : -1, 300);
  }

  /** The index is worked out every tick, and a basket of all fifty goes in every twenty. */
  private arbitrage(): void {
    let index = 0;
    for (let i = 0; i < SHARES; i++) index += middle(this.books[i]!);
    if (this.tick % 20 !== 0) return;
    const way: Way = index / SHARES > middle(this.books[SHARES]!) ? -1 : 1, owner = this.first + EXTRA.programs + EXTRA.pairs;
    for (let i = 0; i < SHARES; i++) market(this.desks[i]!, owner, way, 50);
    market(this.desks[SHARES]!, owner, way === 1 ? -1 : 1, 500);
  }

  private pairs(): void {
    for (let i = 0; i < EXTRA.pairs; i++) {
      if ((this.tick + i) % 15 !== 0) continue;
      const a = this.desks[i * 2]!, b = this.desks[i * 2 + 1]!, owner = this.first + EXTRA.programs + i, way = middle(a.book) > middle(b.book) ? -1 : 1;
      market(a, owner, way, 100);
      market(b, owner, way === 1 ? -1 : 1, 100);
    }
  }

  /** Forty stops rest on each book, and a few move every tick. */
  private refreshStops(): void {
    const i = this.tick % BOOKS, desk = this.desks[i]!, list = this.stops[i]!;
    while (list.length) desk.book.cancel(list.pop()!);
    const mid = Math.round(middle(desk.book));
    for (let k = 0; k < EXTRA.stops; k++) {
      const way: Way = k % 2 ? 1 : -1;
      list.push(desk.book.submit({ owner: this.first, way, kind: 'stop', qty: 100, stopPx: mid + way * (30 + this.draws.below(80)) }));
      if (k < 4) { const o = limit(desk, this.first, way, 100, mid - way * (20 + k)); if (o) list.push(o); }
    }
  }

  /** The option dealer prices two expiries of forty-one strikes, calls and puts, and their deltas. */
  private dealer(): void {
    const spot = middle(this.books[SHARES]!);
    for (let k = 0; k < STRIKES; k++) {
      const strike = 10_000 + (k % 41 - 20) * 50, spread = 0.01 + 0.00001 * k, d = (spot / strike - 1) / spread;
      const delta = normalCdf(d), other = normalCdf(d - spread);
      this.options[k * 2] = spot * delta - strike * other;
      this.options[k * 2 + 1] = delta;
    }
  }
}
