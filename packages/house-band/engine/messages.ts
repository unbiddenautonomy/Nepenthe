/** What the page and the sound thread say to each other. */
import type { Feel } from '../core/feel.ts';
import type { Lineup } from '../core/lineup.ts';
import type { Card, StyleLetter } from '../core/link.ts';
import type { Mix } from '../core/style.ts';
import type { Kit } from '../synth/drums.ts';

/** A track, the sixteenth note to start from, and a tempo if it is not to be the track's own. */
export interface Asked { number: number; bar: number; step: number; card: Card | null; tempo: number | null; feel: Feel; lineup: Lineup }
export type ToThread =
  /** The drum hits, worked out beforehand by a helper so that the sound thread never has to stop for them. */
  | { kind: 'kit'; kit: Kit }
  | ({ kind: 'play'; style: StyleLetter } & Asked)
  /** The visitor's card, heard from the next bar line. */
  | { kind: 'card'; card: Card | null }
  /** How dark, deep, busy and warm the visitor wants it. The notes follow from the next bar line. */
  | { kind: 'feel'; feel: Feel }
  /** Who plays, on what, and which parts, heard from the next bar line. */
  | { kind: 'lineup'; lineup: Lineup }
  /** Whatever has changed is heard at once, in the middle of a bar. */
  | { kind: 'now' }
  /** One lane sounded at once, as they punch it. It is heard while the band rests too. */
  | { kind: 'tap'; number: number; lane: number; length: number; lineup: Lineup }
  /** Another tempo, heard from the next beat. */
  | { kind: 'tempo'; tempo: number }
  /** How loud the visitor wants each voice. */
  | { kind: 'mix'; mix: Mix }
  | { kind: 'hush' } | { kind: 'go' };
export type FromThread =
  /** A sixteenth note, when it leaves the sound thread, in seconds on the sound's own clock, and the tempo it is played at. */
  | { kind: 'step'; number: number; bar: number; step: number; at: number; tempo: number }
  /** The share of one processor core the band is using, how many blocks came late since it started, and how far it has eased off. */
  | { kind: 'load'; load: number; late: number; eased: number }
  | { kind: 'hushed' };
/** What the helper is asked for, and what it sends back. */
export interface KitWanted { rate: number }
export interface KitMade { rate: number; kit: Kit }
