/** What a catalogue number fixes, and where in the track a bar falls. */
import { between, chance, hash, pick } from './dice.ts';
import type { Key } from './harmony.ts';
import type { Rolls } from './lineup.ts';
import type { Flavour, Section, SectionName, Style } from './style.ts';

export const SIDE = 64, SECTION = 8;

export interface Track {
  number: number;
  style: Style;
  key: Key;
  tempo: number;
  /** Where the second sixteenth of each pair falls, as a percentage. */
  swing: number;
  flavour: Flavour;
  /** Small settings of the sound, each from 0 to 1. */
  tone: { bright: number; echo: number; room: number };
  /** How often the visitor has rolled the dice for each player. Empty as the band wrote it. */
  rolls: Rolls;
}

/** A flavour may be asked for by name, to hear one track in another. Otherwise the number picks it. */
export function trackOf(number: number, style: Style, flavourName?: string): Track {
  const flavour = style.flavours.find((f) => f.name === flavourName) ?? pick(style.flavours, number, style.name, 'flavour');
  // The key hangs on the number alone, so that a change of style keeps it.
  const mode = chance(number, 'mode') < 0.6 ? 'minor' : 'dorian';
  return {
    number, style, flavour,
    key: { root: hash(number, 'root') % 12, mode, scale: style.scales[mode], major: flavour.major },
    tempo: between(style.tempo, number, style.name, 'tempo'),
    swing: between(style.swing, number, style.name, 'swing'),
    tone: { bright: chance(number, style.name, 'bright'), echo: chance(number, style.name, 'echo'), room: chance(number, style.name, 'room') },
    rolls: {},
  };
}

/** `side` counts from 0, and `at` is the bar's place in its section from 1 to 8. */
export interface Place { side: number; name: SectionName; section: Section; at: number; last: boolean }
export function placeOf({ number, style }: Track, bar: number): Place {
  const side = Math.floor(bar / SIDE), later = style.laterSides;
  // Taking turns keeps an order from following itself.
  const order = side === 0 ? style.firstSide : later[(hash(number, 'order') + side) % later.length]!;
  const name = order[Math.floor((bar % SIDE) / SECTION)]!, at = (bar % SECTION) + 1;
  return { side, name, section: style.sections[name], at, last: at === SECTION };
}
/** A setting that moves evenly from the first bar of a section to the last: its value as a bar starts and as it ends. */
export const across = ([from, to]: readonly [number, number], at: number): readonly [number, number] =>
  [from + ((to - from) * (at - 1)) / SECTION, from + ((to - from) * at) / SECTION];
