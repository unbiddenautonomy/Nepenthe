/** What the page and the sound thread say to each other. */
import type { Card, StyleLetter } from '../core/link.ts';
import type { Player } from '../core/style.ts';
import type { Kit } from '../synth/drums.ts';

/** A track, and the sixteenth note to start from. */
export interface Asked { number: number; bar: number; step: number; card: Card | null }
export type ToThread =
  /** The drum hits, worked out beforehand by a helper so that the sound thread never has to stop for them. */
  | { kind: 'kit'; kit: Kit }
  | ({ kind: 'play'; style: StyleLetter } & Asked)
  /** The visitor's card, heard from the next bar line. */
  | { kind: 'card'; card: Card | null }
  /** One lane sounded at once, as they punch it. It is heard while the band rests too. */
  | { kind: 'tap'; number: number; lane: number; length: number }
  /** The players the visitor has silenced. */
  | { kind: 'silence'; players: readonly Player[] }
  | { kind: 'hush' } | { kind: 'go' };
export type FromThread =
  /** A sixteenth note, and when it leaves the sound thread, in seconds on the sound's own clock. */
  | { kind: 'step'; number: number; bar: number; step: number; at: number }
  /** The share of one processor core the band is using, how many blocks came late since it started, and how far it has eased off. */
  | { kind: 'load'; load: number; late: number; eased: number }
  | { kind: 'hushed' };
/** What the helper is asked for, and what it sends back. */
export interface KitWanted { rate: number }
export interface KitMade { rate: number; kit: Kit }
