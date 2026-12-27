import type { Paise, Source, Time } from './feed.ts';

/**
 * What was really going on in a session. Only a market whose truth is known can say, and it says so once the session has ended.
 * A name in a sentence is written as on the wire, in braces.
 */

/** Who trades. `early` is an everyday trader who knew of a headline before it printed. */
export type Kind = 'you' | 'maker' | 'regular' | 'early' | 'value' | 'trend';
export type Other = Exclude<Kind, 'you'>;
/** What they are called, and what they go by. */
export const KINDS: Record<Kind, { name: string; goes: string }> = {
  you: { name: 'You', goes: 'Your own orders, all together' },
  maker: { name: 'Market makers', goes: 'They quote both sides all day, and know no more than the tape' },
  regular: { name: 'Everyday traders', goes: 'They trade for reasons of their own, and know no more than the tape' },
  early: { name: 'Early traders', goes: 'They knew of a headline before it printed' },
  value: { name: 'Value traders', goes: 'Each has a fair idea of what the share is worth' },
  trend: { name: 'Trend followers', goes: 'They buy what rises and sell what falls' },
};
/** Those who know more than the tape shows. */
export const KNEW: ReadonlySet<Kind> = new Set<Kind>(['early', 'value']);

/** Something to guess before the X-ray opens. */
export interface Question { id: string; asks: string; options: string[] }
/** Which of the options was right, and why. */
export interface Answer { id: string; right: number; because: string }

/** One of the visitor's fills, seen from the other side. */
export interface Met {
  kind: Other;
  /** When the headline printed that they knew of. */
  knew?: Time;
  /** The visitor arrived, and they were waiting. */
  came: boolean;
  /** What the share was truly worth just then, in paise and parts of one. */
  worth: number;
  /** The middle of the market just then on the same day without the visitor. */
  alone: number;
}

/** What it cost to trade, against the price on the day without the visitor. Each part is below 0 when it was a gain. */
export interface Cost {
  /** Half the gap between the best prices, paid to arrive or earned by waiting. */
  spread: Paise;
  /** What the visitor's own orders did to the price. */
  pushed: Paise;
  /** Where the price was going by itself while an order was on its way. An order that waited for its price has none. */
  drift: Paise;
}

/** One kind of trader on the other side. The results of all of them add up to the session's, before charges. */
export interface Against { kind: Other; fills: number; qty: number; value: Paise; result: Paise }

/** Profit before charges, split by what is known of worth. The two add up to all of it. */
export interface Worth {
  /** What the shares held were worth moved this much the visitor's way. */
  moved: Paise;
  /** What came of trading at a price that was not what the share was worth. */
  price: Paise;
  /** How far below its worth the visitor bought, and how far above it they sold, as a fraction. */
  bought?: number; sold?: number;
}

/** A headline, or what went round among traders and was never printed, with what was behind it. */
export interface Settled {
  /** The headline's own number. Left out when it was never printed. */
  id?: number;
  time: Time;
  /** When the last of several with one story and no headline went round, and how many there were. */
  until?: Time; many?: number;
  instrument: string; source: Source;
  /** Which way it leaned. */
  way: 1 | -1 | 0;
  /** Left out of one that claims nothing. */
  true?: boolean;
  /** What it did to what the share was worth, as a fraction. */
  moves: number;
  /** Somebody traded ahead of it: from when, and how many shares. */
  early?: { from: Time; qty: number };
}

export interface Xray {
  /** What the session ran from and to. */
  from: Time; to: Time;
  answers: Answer[];
  /** One for each of the account's fills, in their order. */
  met: Met[];
  cost: Cost; against: Against[]; worth: Worth;
  lines: Settled[];
  /** The names worth looking at, the first one first. */
  names: string[];
}

/** One name's price beside what it was worth, a point for every so many seconds of the day so far. */
export interface Traced {
  from: Time; every: number;
  price: Paise[];
  worth: number[];
  /** What it stood at when the session ended, and what it was worth then. */
  ended: { price: Paise; worth: number };
  /** Shares that each kind of trader bought in the session, less those they sold. Together they come to nothing. */
  net: Record<Kind, number>;
}
