/** What a visitor can ask for in words, and what each request comes down to: moves on the same faders and buttons they can work by hand. */
import type { Feel } from '../core/feel.ts';
import type { Changer } from '../core/lineup.ts';
import type { Player, Voice } from '../core/style.ts';

export const DIALS = ['tempo', 'bright', 'space', 'drums', 'mood', 'pump', 'bassBusy', 'chordsBusy', 'tuneBusy'] as const satisfies readonly ('tempo' | keyof Feel)[];
/** `beat` is all four drum players at once. */
export const ASKED_VOICES = ['kick', 'clap', 'hats', 'hands', 'bass', 'chords', 'tune', 'yours', 'beat'] as const satisfies readonly (Voice | 'beat')[];
/** Another instrument for one of the three who can change. */
export const ASKED_SOUNDS = ['bassSound', 'chordsSound', 'tuneSound'] as const satisfies readonly `${Changer}Sound`[];
/** The dice, for one player, the drums or everybody. */
export const ASKED_ROLLS = ['kickRoll', 'clapRoll', 'hatsRoll', 'handsRoll', 'bassRoll', 'chordsRoll', 'tuneRoll', 'beatRoll', 'allRoll'] as const satisfies readonly `${Player | 'beat' | 'all'}Roll`[];
/** `more`, `less` and `flip` are about the last change. `scene` says that the other moves belong together. */
export const ACTIONS = ['break', 'drop', 'new', 'undo', 'reset', 'more', 'less', 'flip', 'scene'] as const;
/** `one`, `two` and `three` are the places in `SOUNDS` of core/lineup.ts, and `other` is whichever comes next. */
export const DIAL_WAYS = ['none', 'down', 'up', 'to'] as const, VOICE_WAYS = ['none', 'down', 'up', 'off', 'on', 'only'] as const, SOUND_WAYS = ['none', 'one', 'two', 'three', 'other'] as const, ROLL_WAYS = ['none', 'do', 'keep'] as const;
export const SIZES = ['little', 'plain', 'lots'] as const;
export type Dial = (typeof DIALS)[number];
export type AskedVoice = (typeof ASKED_VOICES)[number];
export type AskedSound = (typeof ASKED_SOUNDS)[number];
export type AskedRoll = (typeof ASKED_ROLLS)[number];
export type Action = (typeof ACTIONS)[number];
export type Target = Dial | AskedVoice | AskedSound | AskedRoll | Action;
export type Way = 'down' | 'up' | 'to' | 'off' | 'on' | 'only' | 'do' | 'keep' | 'one' | 'two' | 'three' | 'other';
export type Size = (typeof SIZES)[number];
const among = <T extends string>(list: readonly T[]) => (t: string): t is T => (list as readonly string[]).includes(t);
export const isDial = among(DIALS), isVoice = among(ASKED_VOICES), isSound = among(ASKED_SOUNDS), isRoll = among(ASKED_ROLLS), isAction = among(ACTIONS);
export interface Move {
  target: Target; way: Way; size: Size;
  /** How sure the reader is, from 0 to 1. */
  sure: number;
  /** Beats a minute, for a tempo asked for by its number. */
  to?: number;
  /** The word it hangs on, and the place of that word among `wordsOf` the request. */
  word?: string; at?: number;
}
export interface Answer {
  /** What it is sure enough of to do at once. */
  moves: Move[];
  /** What it might have meant, best first, when it is not sure of anything. */
  guesses: Move[];
  /** Whether some of it asks for something the band cannot do. */
  outside: boolean;
  /** Whether the moves belong together, as a place or a moment. */
  scene: boolean;
  /** The likeliest few, done or not, for whoever wants to look behind it. */
  seen: Move[];
}

const WORD = /\d+|[a-z]+|[^\sa-z\d]/g;
/** The words a request is read as. Must stay the same as `words` in ask/train/train.py. */
export const wordsOf = (text: string): string[] => (text.toLowerCase().replace(/['’`]/g, '').match(WORD) ?? []);
/** Where each of those words stands in the request as it was typed. */
export function placesOf(text: string): [start: number, end: number][] {
  const kept = [...text.matchAll(/[^'’`]/g)].map((m) => m.index);
  // A few capital letters grow when they are made small, and then nothing lines up.
  const low = text.toLowerCase();
  return low.length !== text.length ? [] : [...low.replace(/['’`]/g, '').matchAll(WORD)].map((m) => [kept[m.index]!, kept[m.index + m[0].length - 1]! + 1]);
}
/** The tempo named in a request, if there is one that could be a tempo. */
export function tempoIn(text: string): number | undefined {
  const found = [...text.matchAll(/\d+/g)].map(Number).filter((n) => n >= 40 && n <= 250);
  return found.at(-1);
}
/** A part that is kept says something only beside one that changes, or on its own. Beside any other wish it is left alone anyway. */
export function tidy(moves: readonly Move[]): Move[] {
  const others = moves.filter((m) => m.way !== 'keep');
  return moves.filter((m) => m.way !== 'keep' || !others.length || others.some((o) => isRoll(o.target)));
}

const SHORT: Partial<Record<Way, string>> = { down: '-', up: '+', off: '0', on: '1', only: '!', to: '=', keep: '*', other: ':other' };
const KINDS: Record<AskedSound, readonly string[]> = { bassSound: ['round', 'gliding', 'rolling'], chordsSound: ['piano', 'saws', 'reeds'], tuneSound: ['voice', 'square', 'pluck'] };
/** One move the way the test files write it. */
export const writtenMove = ({ target, way, to }: Move): string => {
  const kind = (SOUND_WAYS as readonly string[]).indexOf(way) - 1;
  return target + (isSound(target) && kind >= 0 && kind < 3 ? `:${KINDS[target][kind]}` : SHORT[way] ?? '') + (way === 'to' ? to ?? '' : '');
};
/** A set of moves the way the test files write it. */
export const written = (moves: readonly Move[]): string => (moves.length ? moves.map(writtenMove).sort().join(' ') : '?');
