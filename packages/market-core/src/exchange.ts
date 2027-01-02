import type { Book } from './book.ts';
import { onTick, type Listed } from './listing.ts';
import { stream, type Stream } from './random.ts';
import { bandStep, CLOSING_BAND, haltFor, HOURS, MOVING_BAND } from './rulebook.ts';
import type { Paise, Tick, Way } from './units.ts';

/** Where the day has got to. A pre-open also follows a halt. */
export type Phase = 'pre-open' | 'trading' | 'halt' | 'closing' | 'after';
/** What the exchange will take now. */
export type Taking = 'all' | 'limits' | 'nothing';

/** What one instrument has done today. */
export interface Figures {
  /** The first price of the day, or 0 before there is one. */
  open: Paise; high: Paise; low: Paise;
  /** The day's official close, or 0 before there is one. */
  close: Paise;
  volume: number;
  /** Paise that changed hands. */
  value: number;
}

/** One side's traders near a band, who show that a move is wide and not one hand's work. */
interface Pressing { way: Way; trades: number; buyers: Set<number>; sellers: Set<number> }
interface Band { widened: number; pressing: Pressing | undefined; /** When it moves, and which way. */ moves: Tick; toward: Way }
type AuctionHours = (typeof HOURS)['preOpen' | 'closing'];

/** The exchange around the books: the day's sessions and their auctions, the bands that move, and the halts of the whole market. */
export class Exchange {
  phase: Phase = 'pre-open';
  taking: Taking = 'nothing';
  readonly figures: Figures[];
  /** The index's move from yesterday's close, as a fraction. */
  move = 0;
  private readonly listed: readonly Listed[];
  private readonly books: Book[];
  private readonly draws: Stream;
  private readonly bands: Band[];
  /** Trade in the window the closing auction starts from: paise, then shares. */
  private readonly average: [number, number][];
  private hours: AuctionHours = HOURS.preOpen;
  /** Orders stop here, at a moment nobody can know. */
  private stopsAt: Tick = 0;
  /** The deepest halt so far, as the move that caused it. */
  private halted = 0;
  private resumes = Infinity;
  private readonly rest: number;

  /** `rest` is the index's share of companies that are not traded here. They count as standing still, so that one company on its own does not stop a whole market. */
  constructor(listed: readonly Listed[], books: Book[], seed: string, rest = 0) {
    this.listed = listed;
    this.rest = rest;
    this.books = books;
    this.draws = stream(seed, 'exchange');
    this.figures = listed.map(() => ({ open: 0, high: 0, low: 0, close: 0, volume: 0, value: 0 }));
    this.bands = listed.map(() => ({ widened: 0, pressing: undefined, moves: Infinity, toward: 1 }));
    this.average = listed.map(() => [0, 0]);
  }

  /** Runs at the start of every tick, and says whether the phase has changed. */
  act(tick: Tick): boolean {
    const before = this.phase;
    if (this.phase === 'trading') {
      if (tick === HOURS.closes) this.stop('closing');
      else { this.watchIndex(tick); this.moveBands(tick); }
    } else if (this.phase === 'pre-open') this.auction(tick);
    else if (this.phase === 'closing') this.auction(tick);
    else if (this.phase === 'halt' && tick === this.resumes) {
      const { preOpen } = HOURS, late = tick - preOpen.opens;
      this.phase = 'pre-open';
      this.hours = Object.fromEntries(Object.entries(preOpen).map(([k, t]) => [k, t + late])) as AuctionHours;
      this.auction(tick);
    } else if (this.phase === 'halt' && tick === HOURS.closing.matches) this.finish();
    return this.phase !== before;
  }

  /** Takes note of a trade. */
  traded(book: Book, px: Paise, qty: number, buyer: number, seller: number, tick: Tick): void {
    const f = this.figures[book.id]!, listed = this.listed[book.id]!;
    if (f.open === 0) { f.open = px; f.high = px; f.low = px; }
    if (px > f.high) f.high = px;
    if (px < f.low) f.low = px;
    f.volume += qty;
    f.value += px * qty;
    if (tick >= HOURS.reference.from && tick < HOURS.reference.to) { const a = this.average[book.id]!; a[0] += px * qty; a[1] += qty; }
    const near = listed.close * (MOVING_BAND.start - MOVING_BAND.triggerAt);
    if (this.phase === 'trading' && (px >= book.high - near || px <= book.low + near)) this.press(this.bands[book.id]!, px >= book.high - near ? 1 : -1, buyer, seller, tick);
  }

  /** The price the closing auction is held around: the average of the last quarter of an hour. */
  reference(i: number): Paise {
    const [value, qty] = this.average[i]!, { tick } = this.listed[i]!;
    return qty ? onTick(value / qty, tick) : this.books[i]!.last;
  }

  private auction(tick: Tick): void {
    const { hours: w } = this, closing = this.phase === 'closing';
    if (tick === w.opens) {
      this.taking = 'all';
      this.stopsAt = w.closesFrom + this.draws.below(w.closesBy - w.closesFrom);
      this.books.forEach((book, i) => {
        if (!closing) { book.startAuction(book.last); return; }
        const at = this.reference(i), { tick: step } = this.listed[i]!;
        book.startAuction(at, onTick(at * (1 - CLOSING_BAND), step, Math.ceil), onTick(at * (1 + CLOSING_BAND), step, Math.floor));
      });
    }
    if (tick === w.limitOnly) this.taking = 'limits';
    if (tick === this.stopsAt) this.taking = 'nothing';
    if (tick === w.matches) {
      if (closing) { this.finish(); return; }
      for (const book of this.books) { book.uncross('carry'); book.shut(); }
    }
    if (tick === w.ends) {
      for (const book of this.books) book.open();
      this.phase = 'trading';
      this.taking = 'all';
    }
  }

  private stop(phase: Phase): void {
    this.phase = phase;
    this.taking = 'nothing';
    this.hours = HOURS.closing;
    for (const book of this.books) book.shut();
  }

  /** The day's official close is the auction's price, or its reference when nothing traded in it. A market halted for the day closes where it stood. */
  private finish(): void {
    this.books.forEach((book, i) => {
      const cross = book.phase === 'auction' ? book.uncross('cancel') : undefined;
      if (!cross) book.cancelAll(() => true, 'session');
      if (cross && cross.qty === 0) book.last = book.reference;
      this.figures[i]!.close = book.last;
      book.shut();
    });
    this.phase = 'after';
    this.taking = 'nothing';
  }

  private watchIndex(tick: Tick): void {
    let move = 0, shares = this.rest;
    for (let i = 0; i < this.listed.length; i++) { const { share, close } = this.listed[i]!; move += share * (this.books[i]!.last / close - 1); shares += share; }
    this.move = move / shares;
    const halt = haltFor(this.move, tick);
    if (!halt || halt.move <= this.halted) return;
    this.halted = halt.move;
    for (const book of this.books) book.cancelAll(() => true, 'session');
    this.stop('halt');
    this.resumes = halt.ticks === 'day' ? Infinity : tick + halt.ticks;
  }

  /** Enough trades from enough hands at the edge of a band set it to move, after a wait. */
  private press(band: Band, way: Way, buyer: number, seller: number, tick: Tick): void {
    if (band.moves < Infinity) return;
    if (band.pressing?.way !== way) band.pressing = { way, trades: 0, buyers: new Set(), sellers: new Set() };
    const p = band.pressing, { trades, clients } = MOVING_BAND.needs;
    p.trades++;
    p.buyers.add(buyer);
    p.sellers.add(seller);
    if (p.trades < trades || p.buyers.size < clients || p.sellers.size < clients) return;
    band.pressing = undefined;
    band.moves = tick + bandStep(band.widened, tick).wait;
    band.toward = way;
  }

  private moveBands(tick: Tick): void {
    for (let i = 0; i < this.bands.length; i++) {
      const band = this.bands[i]!;
      if (tick < band.moves) continue;
      const { close, tick: step } = this.listed[i]!, book = this.books[i]!, by = band.toward * onTick(close * bandStep(band.widened, tick).widens, step);
      band.widened++;
      band.moves = Infinity;
      book.setBand(book.low + by, book.high + by);
    }
  }
}
