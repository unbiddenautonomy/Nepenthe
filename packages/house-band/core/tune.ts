/** The band's own tune: a call, then a shorter answer, over two bars. */
import { between, chance, hash, pick, rolled } from './dice.ts';
import { above, modulo, OCTAVE } from './harmony.ts';
import { STEPS } from './link.ts';
import type { Rhythm } from './style.ts';
import type { Track } from './track.ts';

const TUNE_FLOOR = 55;
/** A lane's key on the piano. The lanes are the track's seven-note scale over two octaves. */
export const laneKey = ({ key }: Track, lane: number): number => TUNE_FLOOR + modulo(key.root - TUNE_FLOOR, OCTAVE) + above(key, lane);
/** The five-note scale as steps of the seven-note one, over the two octaves the visitor's card covers. */
export const FIVE = [0, 2, 3, 4, 6, 7, 9, 10, 11, 13] as const;
export const hits = (r: Rhythm): number[] => [...r].flatMap((c, i) => (c === '.' ? [] : [i]));

/** `rung` counts notes of the five-note scale from the bottom of the card. */
export interface TuneNote { step: number; rung: number; length: number; part: 'call' | 'answer' }
const inside = (rung: number): number => Math.max(0, Math.min(FIVE.length - 1, rung));
/** Where an answer comes to rest: mostly the key's own note, sometimes the fifth below it. */
const RESTS = [5, 5, 5, 3], TURN = 3, RISE = 4, LONGEST = 8;

/** The phrase as it goes by for the first, second, third or fourth time in a section. The third changes the call and the fourth rises. */
export function phrase({ number, style: { calls, answers }, rolls }: Track, side: number, pass: number): TuneNote[] {
  const roll = rolls.tune ?? 0, again = roll ? ['roll', roll] : [], call = pass === TURN ? 'second call' : 'call', up = pass === RISE ? 1 : 0;
  const start = between([3, 6], number, 'tune', side, 'start', ...again), rest = pick(RESTS, number, 'tune', side, 'rest', ...again);
  const shape = pick(calls.shapes, number, 'tune', side, call, 'shape', ...again), end = pick(answers.shapes, number, 'tune', side, 'answer', 'shape', ...again);
  const rhythm = (list: readonly Rhythm[], what: string) => hits(list[rolled(hash(number, 'tune', side, what, 'rhythm') % list.length, list.length, roll, number, what)]!), first = rhythm(calls.rhythms, call), second = rhythm(answers.rhythms, 'answer');
  const notes = [
    ...first.map((step, i) => ({ step, rung: inside(start + up + shape[i % shape.length]!), part: 'call' as const })),
    ...second.map((step, i) => ({ step: step + STEPS, rung: inside(rest + up + end[end.length - second.length + i]!), part: 'answer' as const })),
  ];
  return notes.map((n, i) => ({ ...n, length: Math.min(LONGEST, (notes[i + 1]?.step ?? 2 * STEPS) - n.step) }))
    // Now and then a repeat leaves a note out, but never the first or the last.
    .filter((_, i) => pass === 1 || i === 0 || i === notes.length - 1 || chance(number, 'tune', side, 'rest', pass, i) > 0.08);
}
