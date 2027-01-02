import { PAIRS } from './crowd/pairs.ts';
import type { Paise } from './units.ts';
import { INSTITUTIONS } from './world/settings.ts';

/** Traders who may hold any company: the visitor, who is 0, and those who trade the whole market. The rest hold one company each. */
export const EVERYWHERE = 64;
/** The number an institution trades under, by its place in `INSTITUTIONS`. */
export const ownerOf = (who: number): number => 1 + who;
/** The number of the first pairs trader, and the spoofer's, which comes after the last. */
export const FIRST_PAIR = 1 + INSTITUTIONS.length;
export const SPOOFER = FIRST_PAIR + PAIRS.length;
/** Three numbers for whoever a rare event of the day happens to. */
export const WILD = SPOOFER + 1;
if (WILD + 3 > EVERYWHERE) throw new RangeError('There are more traders of the whole market than the ledger has room for');
/** The trading desk that watches a company, by the company's place among the fifty. */
const DESKS = INSTITUTIONS.flatMap(({ kind }, who) => (kind === 'trading desk' ? [who] : []));
export const watcherOf = (company: number): number => ownerOf(DESKS[company % DESKS.length]!);

/** Who holds what. Every trade moves cash one way and shares the other, so neither is ever made or lost. */
export class Ledger {
  readonly cash: Float64Array;
  /** Shares by instrument, then by the traders who may hold it. */
  private readonly shares: Float64Array[];
  private readonly crowd: number;

  /** `crowd` is how many traders each instrument has to itself. */
  constructor(instruments: number, crowd: number) {
    this.crowd = crowd;
    this.cash = new Float64Array(EVERYWHERE + instruments * crowd);
    this.shares = Array.from({ length: instruments }, () => new Float64Array(EVERYWHERE + crowd));
  }

  /** The first number of the traders one instrument has to itself. */
  firstOf(instrument: number): number { return EVERYWHERE + instrument * this.crowd; }
  held(instrument: number, owner: number): number { return this.shares[instrument]![this.place(instrument, owner)]!; }
  /** Every holding in an instrument, which come to nothing between them. */
  holdings(instrument: number): number[] { return [...this.shares[instrument]!]; }

  trade(instrument: number, px: Paise, qty: number, buyer: number, seller: number): void {
    const shares = this.shares[instrument]!;
    this.cash[buyer]! -= px * qty;
    this.cash[seller]! += px * qty;
    shares[this.place(instrument, buyer)]! += qty;
    shares[this.place(instrument, seller)]! -= qty;
  }

  private place(instrument: number, owner: number): number { return owner < EVERYWHERE ? owner : owner - instrument * this.crowd; }
}
