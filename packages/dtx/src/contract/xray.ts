import type { Paise, Source, Time } from './feed.ts';

/**
 * What was really going on in a session. Only a market whose truth is known can say, and it says so once the session has ended.
 * A name in a sentence is written as on the wire, in braces.
 */

/** Who trades. `early` is an everyday trader who knew of a headline before it printed, and `trouble` is whoever something rare happened to. */
export type Kind = 'you' | 'maker' | 'regular' | 'early' | 'value' | 'trend' | 'day' | 'large' | 'desk' | 'pairs' | 'spoofer' | 'trouble';
export type Other = Exclude<Kind, 'you'>;
/** What they are called, and what they go by. */
export const KINDS: Record<Kind, { name: string; goes: string }> = {
  you: { name: 'You', goes: 'Your own orders, all together' },
  maker: { name: 'Market makers', goes: 'They quote both sides all day, and know no more than the tape' },
  regular: { name: 'Everyday traders', goes: 'They trade for reasons of their own, and know no more than the tape' },
  early: { name: 'Early traders', goes: 'They knew of a headline before it printed' },
  value: { name: 'Value traders', goes: 'Each has a fair idea of what the share is worth' },
  trend: { name: 'Trend followers', goes: 'They buy what rises and sell what falls' },
  day: { name: 'Day traders', goes: 'They trade on borrowed money, keep stops, and are out by the close' },
  large: { name: 'Institutions', goes: 'They work large orders over days, and show as little as they can' },
  desk: { name: 'Trading desks', goes: 'They wait for a break that fails, and trade the way back' },
  pairs: { name: 'Pairs traders', goes: 'They hold one company of a sector against another' },
  spoofer: { name: 'The spoofer', goes: 'Shows large orders it never means to fill' },
  trouble: { name: 'Somebody in trouble', goes: 'A mistake or a bad bet that had to be traded out of' },
};
/** Those who are not in every name every day. A list leaves them out of a name that they never traded. */
export const SOMETIMES: ReadonlySet<Kind> = new Set<Kind>(['desk', 'pairs', 'spoofer', 'trouble']);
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
  /** Left out when it was about the whole market. */
  instrument?: string; source: Source;
  /** Which way it leaned. */
  way: 1 | -1 | 0;
  /** Left out of one that claims nothing. */
  true?: boolean;
  /** What it did to what the share was worth, or the whole market when it was about all of it, as a fraction. */
  moves: number;
  /** Somebody traded ahead of it: from when, and how many shares. */
  early?: { from: Time; qty: number };
}

/** The weather a day was drawn in. Nobody is told of it while they trade. */
export interface Weather {
  regime: 'quiet rise' | 'choppy range' | 'correction' | 'panic' | 'recovery';
  /** Sessions it had held before this one. */
  held: number;
  kind: 'range' | 'trend' | 'gap' | 'event' | 'stress';
  /** How rough the day was, against a usual one of 1. */
  rough: number;
  /** The outside cause that set it off this morning. */
  shock?: string;
  /** Something that happens to few sessions, told in a sentence. */
  rare?: { time: Time; instrument?: string; says: string };
}
/** A large order of an institution, which can run for days. */
export interface Large {
  /** Whose it was. They are kinds, and no real firm is meant. */
  who: string;
  side: 'buy' | 'sell';
  /** Why they wanted it, and how they worked it. */
  why: string; how: string;
  /** Shares it was for in all, what it had before this day, and what it traded in it. */
  total: number; before: number; done: number;
  /** Which of its sessions this was, from 1, and how many it was given. */
  day: number; days: number;
}
/** An order that somebody showed and never meant, and took back. */
export interface Wall { time: Time; until: Time; side: 'buy' | 'sell'; qty: number; px: Paise }
/** What moved the worth of one share since yesterday's close, as fractions that add up to the whole move. A cause counts with what it did through the market as a whole. */
export interface Pull { of: 'cue' | 'market' | 'industry' | 'company' | 'fixtures' | 'stories'; /** Which cause it was. */ cue?: string; night: number; day: number }

export interface Xray {
  /** What the session ran from and to. */
  from: Time; to: Time;
  answers: Answer[];
  /** One for each of the account's fills, in their order. */
  met: Met[];
  cost: Cost; against: Against[]; worth: Worth;
  lines: Settled[];
  weather: Weather;
  /** The names worth looking at, the first one first. */
  names: string[];
}

/** One name's price beside what it was worth, a point for every so many seconds of the day so far. */
export interface Traced {
  from: Time; every: number;
  price: Paise[];
  worth: number[];
  /** What moved its worth, the largest first. */
  pulls: Pull[];
  /** What it stood at when the session ended, and what it was worth then. */
  ended: { price: Paise; worth: number };
  /** Shares that each kind of trader bought in the session, less those they sold. Together they come to nothing. */
  net: Record<Kind, number>;
  /** The large orders that were worked in the name that day, the largest first. */
  large: Large[];
  walls: Wall[];
  /** Stops that day traders left with the exchange, and how many of them the price reached. */
  stops: { set: number; hit: number };
}
