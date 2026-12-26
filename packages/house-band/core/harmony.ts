/** Scales, chords and how the hands hold them. */
import type { Loop, Scale } from './style.ts';

const LETTERS = 'CDEFGAB', NATURAL = [0, 2, 4, 5, 7, 9, 11];
/** The twelve roots as minor keys are usually spelt: a letter, then a flat or a sharp. */
const ROOTS = [[0, 0], [0, 1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [6, -1], [6, 0]] as const;
export const SEVEN = 7, OCTAVE = 12;

/** What the number fixes about the key. `major` is the fifth chord with a major third. */
export interface Key { root: number; mode: 'minor' | 'dorian'; scale: Scale; major: boolean }
export interface Chord { degree: number; root: number; keys: readonly number[]; name: string; spoken: string }

export const modulo = (a: number, b: number): number => ((a % b) + b) % b;
/** Semitones from the key's root up to a step of its scale, over any number of octaves. */
export const above = (key: Key, step: number): number => OCTAVE * Math.floor(step / SEVEN) + key.scale.steps[modulo(step, SEVEN)]!;

/** A scale step's name, spelt with one letter for each step. `sharper` is for the raised seventh. */
export function noteName(key: Key, step: number, sharper = 0): string {
  const [letter, sign] = ROOTS[key.root]!, at = (letter + modulo(step, SEVEN)) % SEVEN;
  const wanted = NATURAL[letter]! + sign + above(key, modulo(step, SEVEN)) + sharper, plain = NATURAL[at]! + (letter + modulo(step, SEVEN) >= SEVEN ? OCTAVE : 0);
  const bend = wanted - plain;
  return LETTERS[at]! + (bend < 0 ? '♭'.repeat(-bend) : '♯'.repeat(bend));
}
export const keyName = (key: Key): string => `${noteName(key, 0)} ${key.mode === 'dorian' ? 'dorian' : 'minor'}`;

const FIFTH = 4;
export const isMajorFifth = (key: Key, degree: number): boolean => key.major && degree === FIFTH;
/** A ninth chord on a step of the scale, as semitones above the key's root. The third, fifth, seventh and ninth: the bass has the root. */
export function chordAt(key: Key, degree: number): Chord {
  const root = above(key, degree), up = (n: number) => above(key, degree + n) - root, major = isMajorFifth(key, degree);
  // A ninth a semitone above the root sounds sour, so those chords double the root instead.
  const ninth = up(8) === 14 && !major, third = major ? 4 : up(2), seventh = up(6);
  const kind = third === 3 ? 'm' : seventh === 11 ? 'maj' : '', number = ninth ? 9 : 7, name = noteName(key, degree);
  return {
    degree, root, keys: [third, up(4), seventh, ninth ? 14 : 12].map((k) => root + k),
    name: `${name}${kind}${number}`, spoken: `${name} ${{ m: 'minor ', maj: 'major ', '': '' }[kind]}${number}`,
  };
}
/** Whether a key on the piano is one of a chord's own notes, its root included. */
export const belongs = (key: Key, chord: Chord, note: number): boolean => [chord.root, ...chord.keys].some((k) => modulo(note - key.root - k, OCTAVE) === 0);

const LOWEST = 53, HIGHEST = 76, MIDDLE = 63;
/** Every way to stack a chord's four notes near the middle of the keyboard, without mud at the bottom. */
function stacks(key: Key, chord: Chord): number[][] {
  const pitches = chord.keys.map((k) => modulo(key.root + k, OCTAVE)).sort((a, b) => a - b), all: number[][] = [];
  for (let turn = 0; turn < pitches.length; turn++) for (let base = 48; base <= 60; base += OCTAVE) {
    const stack = pitches.map((_, i) => base + pitches[(turn + i) % pitches.length]! + (turn + i >= pitches.length ? OCTAVE : 0));
    if (stack[0]! >= LOWEST && stack[3]! <= HIGHEST && stack[1]! - stack[0]! > 2) all.push(stack);
  }
  return all;
}
const roughness = (s: readonly number[]): number => Math.abs((s[0]! + s[1]! + s[2]! + s[3]!) / 4 - MIDDLE) * 0.4 + (s[3]! - s[2]! < 2 ? 3 : 0) + (s[2]! - s[1]! < 2 ? 1 : 0);
const travel = (a: readonly number[], b: readonly number[]): number => a.reduce((sum, k, i) => sum + Math.abs(k - b[i]!), 0);

const held = new Map<string, readonly (readonly number[])[]>();
/** How the hands hold each chord of a loop, so that going all the way round moves them as little as possible. */
export function voicings(key: Key, loop: Loop): readonly (readonly number[])[] {
  const id = `${key.root} ${key.mode} ${key.major} ${loop.join(' ')}`, known = held.get(id);
  if (known) return known;
  const choices = loop.map((d) => stacks(key, chordAt(key, d)));
  let best: number[][] = [], least = Infinity;
  for (const first of choices[0]!) {
    let paths = [{ cost: roughness(first), way: [first] }];
    for (const next of choices.slice(1)) paths = next.map((s) => {
      const from = paths.reduce((a, b) => (b.cost + travel(b.way.at(-1)!, s) < a.cost + travel(a.way.at(-1)!, s) ? b : a));
      return { cost: from.cost + travel(from.way.at(-1)!, s) + roughness(s), way: [...from.way, s] };
    });
    for (const p of paths) { const cost = p.cost + travel(p.way.at(-1)!, first); if (cost < least) { least = cost; best = p.way; } }
  }
  held.set(id, best);
  return best;
}
