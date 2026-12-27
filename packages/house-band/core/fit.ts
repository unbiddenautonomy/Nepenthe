/**
 * How the band makes room for the visitor's notes. It never moves one of them. It picks other chords, and holds
 * them so that nothing rubs.
 */
import { above, chordAt, modulo, OCTAVE, voicings, type Chord, type Key } from './harmony.ts';
import { STEPS, type Card, type Hole } from './link.ts';
import type { Loop, Scale } from './style.ts';
import type { Track } from './track.ts';
import { laneKey } from './tune.ts';

const LOOP = 4, BEAT = 4;
/** The visitor's holes in one bar, with their steps counted from its start. The card comes round again and again. */
export const holesIn = (card: Card | null, bar: number): readonly Hole[] =>
  card ? card.holes.filter((h) => Math.floor(h.step / STEPS) === bar % card.bars).map((h) => ({ ...h, step: h.step % STEPS })) : [];

export interface Harmony { chords: readonly Chord[]; stacks: readonly (readonly number[])[] }
/** What a bar gives for the chord the track would have played anyway, and for a change of chord its style already uses. */
const OWN = 1.1, USUAL = 0.5;
/** How well a note sits in a chord. The first three carry it, the next two colour it, and a note a semitone off rubs. */
const CARRIES = 1, COLOURS = 0.75, RESTS = -0.3, RUBS = -1.2;

const rubs = (a: number, b: number): boolean => [1, OCTAVE - 1].includes(modulo(a - b, OCTAVE));
function suits(key: Key, chord: Chord, holes: readonly Hole[]): number {
  let sum = 0;
  for (const { step, lane, length } of holes) {
    const note = above(key, lane), place = [chord.root, ...chord.keys].findIndex((k) => modulo(k - note, OCTAVE) === 0);
    const weight = (step % BEAT === 0 ? 1 : step % 2 === 0 ? 0.6 : 0.4) * (length >= BEAT ? 1.3 : 1);
    sum += weight * (place >= 0 ? (place < 3 ? CARRIES : COLOURS) : [chord.root, ...chord.keys].some((k) => rubs(k, note)) ? RUBS : RESTS);
  }
  return sum;
}
/** The fifth chord keeps its major third unless one of the visitor's notes rubs against it. */
const settled = (key: Key, degree: number, holes: readonly Hole[]): Chord => {
  const chord = chordAt(key, degree);
  return chord.raised && holes.some((h) => rubs(chord.keys[0]!, above(key, h.lane))) ? chordAt(key, degree, true) : chord;
};

const usual = new Map<Scale, Set<string>>();
/** Every change of chord in the style's own loops. */
function changes(scale: Scale): Set<string> {
  let known = usual.get(scale);
  if (!known) usual.set(scale, known = new Set(scale.loops.flatMap((l) => l.map((d, i) => `${d} ${l[(i + 1) % l.length]}`))));
  return known;
}

const DEGREES = [0, 1, 2, 3, 4, 5, 6], worked = new Map<string, Harmony>(), MANY = 64;
/** The chords for one time round a loop, or round the card where that is longer, and how the hands hold them. */
export function harmonyOf(track: Track, loop: Loop, card: Card | null): Harmony {
  const { key } = track;
  if (!card?.holes.length) { const chords = loop.map((d) => chordAt(key, d)); return { chords, stacks: voicings(key, chords) }; }
  const id = `${key.root} ${key.mode} ${key.major} ${loop.join('')} ${card.bars} ${card.holes.map((h) => `${h.step}.${h.lane}.${h.length}`).join(' ')}`, known = worked.get(id);
  if (known) return known;

  const size = Math.max(LOOP, card.bars), holes = Array.from({ length: size }, (_, i) => holesIn(card, i)), ways = changes(key.scale);
  const choices = holes.map((h, i) => DEGREES.map((d) => { const chord = settled(key, d, h); return { chord, worth: suits(key, chord, h) + (d === loop[i % LOOP] ? OWN : 0) }; }));
  const change = (a: Chord, b: Chord) => (ways.has(`${a.degree} ${b.degree}`) ? USUAL : 0);
  // The loop has no end, so the way back to the first chord counts as well.
  let best: Chord[] = [], most = -Infinity;
  for (const first of choices[0]!) {
    let paths = [{ worth: first.worth, way: [first.chord] }];
    for (const next of choices.slice(1)) paths = next.map(({ chord, worth }) => {
      const from = paths.reduce((a, b) => (b.worth + change(b.way.at(-1)!, chord) > a.worth + change(a.way.at(-1)!, chord) ? b : a));
      return { worth: from.worth + change(from.way.at(-1)!, chord) + worth, way: [...from.way, chord] };
    });
    for (const p of paths) { const worth = p.worth + change(p.way.at(-1)!, first.chord); if (worth > most) { most = worth; best = p.way; } }
  }
  const harmony = { chords: best, stacks: voicings(key, best, holes.map((h) => h.map(({ lane }) => laneKey(track, lane)))) };
  if (worked.size >= MANY) worked.clear();
  worked.set(id, harmony);
  return harmony;
}
