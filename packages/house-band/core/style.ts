/**
 * The format a style is written in. A style is data and never code: how fast, which chords, which rhythms, who
 * plays when, and which instruments belong together. Three rooms are left open on purpose, because the tracks
 * the band looks up to need them: any tempo from 75 to 170, a drum pattern that is not four to the floor, and
 * a fifth chord with a major third.
 */
import type { StyleLetter } from './link.ts';

export type Range = readonly [number, number];
/** Sixteen characters, one for each sixteenth note of a bar. An `x` is a hit. */
export type Rhythm = string;
/** Sixteen characters for the hand drums: `l` low, `h` high, `s` slap, `t` a light touch. */
export type HandRhythm = string;

export const PLAYERS = ['kick', 'clap', 'hats', 'hands', 'bass', 'chords', 'tune'] as const;
export type Player = (typeof PLAYERS)[number];
/** Everything with a volume of its own: the seven players, and the notes the visitor punches. */
export const VOICES = [...PLAYERS, 'yours'] as const;
export type Voice = (typeof VOICES)[number];
/** How loud each voice is, where 1 is how the band mixed it and 0 is off. Voices left out stay as they are. */
export type Mix = Partial<Record<Voice, number>>;
/** Everything that can be brought in or left out of a section. Some players hold more than one. */
export type Part = 'kick' | 'clap' | 'rim' | 'open' | 'closed' | 'shaker' | 'hands' | 'bass' | 'stabs' | 'pad' | 'tune';
export type SectionName = 'Opening' | 'Groove' | 'Tune' | 'Full' | 'Break' | 'Build' | 'Drop' | 'Wind-down';

export interface Section {
  /** How hard the band plays from the first bar to the last, from 0 to 1. */
  energy: Range;
  /** How far the chords' filter stands open, from 0 to 1. */
  filter: Range;
  /** How much of the room and the echo is heard, from 0 to 1. */
  space: number;
  /** The bar of the section, counted from 1, in which each part comes in. A part left out is silent. */
  enters: Partial<Record<Part, number>>;
  /** How loud the held chords are, from 0 to 1. */
  pad: number;
  /** Uses the second chord loop. */
  away?: true;
  /** The claps double towards a drop, and the last half bar empties. */
  builds?: true;
  /** A crash on the way in, from 0 to 1. */
  crash?: number;
}

export interface Flavour {
  name: string;
  bass: 'round' | 'gliding' | 'rolling';
  chords: 'electric piano' | 'wide saws' | 'reeds';
  /** The longest a chord stab is held, in sixteenths. It never runs into the next one. */
  rings: number;
  tune: 'voice' | 'soft square' | 'plucked string';
  /** The lowest key the bass may use as a root. */
  floor: number;
  /** Hand drums join in. */
  hands: boolean;
  /** The chord on the fifth step takes a major third, the sound of harmonic minor. */
  major: boolean;
  /** How far the other players dip under each kick in decibels, and how long they take to come back in seconds. */
  duck: { depth: number; back: number };
}

/** Four chords, one a bar, as steps of the scale counted from 0. */
export type Loop = readonly [number, number, number, number];
export interface Scale { steps: readonly number[]; loops: readonly Loop[] }

export interface Style {
  letter: StyleLetter;
  name: string;
  tempo: Range;
  /** Where the second sixteenth of each pair falls, as a percentage. 50 is straight. */
  swing: Range;
  /** The list and its order are part of what a number means, so another style keeps the tune by keeping the list. */
  scales: { minor: Scale; dorian: Scale };
  kick: Rhythm;
  clap: Rhythm;
  open: Rhythm;
  /** Light kicks and claps between the beats, for a part the visitor rolls. The band's own part has none. */
  ghosts: { kick: readonly Rhythm[]; clap: readonly Rhythm[] };
  /** How many closed hats, and how many rim clicks, are spread over a bar. */
  closed: readonly number[];
  rim: readonly number[];
  /** How hard each sixteenth of a beat is shaken. */
  shaker: readonly [number, number, number, number];
  /** Other ways to shake it, for a part the visitor rolls. */
  shakers: readonly (readonly [number, number, number, number])[];
  hands: readonly HandRhythm[];
  bass: readonly Rhythm[];
  /** Rhythms for a bass that rolls: sixteenths that fill the space between the kicks. */
  rolls: readonly Rhythm[];
  chords: readonly Rhythm[];
  /** A tune is a call, then a shorter answer. Shapes count steps of the five-note scale from where the phrase starts, or for an answer from where it ends. */
  calls: { rhythms: readonly Rhythm[]; shapes: readonly (readonly number[])[] };
  answers: { rhythms: readonly Rhythm[]; shapes: readonly (readonly number[])[] };
  sections: Record<SectionName, Section>;
  /** Eight sections of eight bars. Later sides take turns with the other orders. */
  firstSide: readonly SectionName[];
  laterSides: readonly (readonly SectionName[])[];
  flavours: readonly Flavour[];
}
