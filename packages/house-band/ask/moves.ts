/** What a visitor can ask for in words, and what each request comes down to: moves on the same faders and buttons they can work by hand. */
import type { Feel } from '../core/feel.ts';
import type { Voice } from '../core/style.ts';

export const DIALS = ['tempo', 'bright', 'space', 'drums', 'mood'] as const satisfies readonly ('tempo' | keyof Feel)[];
/** `beat` is all four drum players at once. */
export const ASKED_VOICES = ['kick', 'clap', 'hats', 'hands', 'bass', 'chords', 'tune', 'yours', 'beat'] as const satisfies readonly (Voice | 'beat')[];
export const ACTIONS = ['break', 'drop', 'new', 'undo', 'reset'] as const;
export const DIAL_WAYS = ['none', 'down', 'up', 'to'] as const, VOICE_WAYS = ['none', 'down', 'up', 'off', 'on', 'only'] as const, SIZES = ['little', 'plain', 'lots'] as const;
export type Dial = (typeof DIALS)[number];
export type AskedVoice = (typeof ASKED_VOICES)[number];
export type Action = (typeof ACTIONS)[number];
export type Target = Dial | AskedVoice | Action;
export type Way = 'down' | 'up' | 'to' | 'off' | 'on' | 'only' | 'do';
export interface Move {
  target: Target; way: Way; size: (typeof SIZES)[number];
  /** How sure the reader is, from 0 to 1. */
  sure: number;
  /** Beats a minute, for a tempo asked for by its number. */
  to?: number;
  /** The word it hangs on, once `Reader.point` has looked for it. */
  word?: string;
}
export interface Answer {
  /** What it is sure enough of to do at once. */
  moves: Move[];
  /** What it might have meant, best first, when it is not sure of anything. */
  guesses: Move[];
  /** Whether some of it asks for something the band cannot do. */
  outside: boolean;
  /** The likeliest few, done or not, for whoever wants to look behind it. */
  seen: Move[];
}

/** The words a request is read as. Must stay the same as `words` in ask/train/train.py. */
export const wordsOf = (text: string): string[] => (text.toLowerCase().replace(/['’`]/g, '').match(/\d+|[a-z]+|[^\sa-z\d]/g) ?? []);
/** The tempo named in a request, if there is one that could be a tempo. */
export function tempoIn(text: string): number | undefined {
  const found = [...text.matchAll(/\d+/g)].map(Number).filter((n) => n >= 40 && n <= 250);
  return found.at(-1);
}

const SHORT: Record<Way, string> = { down: '-', up: '+', off: '0', on: '1', only: '!', to: '=', do: '' };
/** A set of moves the way the test files write it. */
export const written = (moves: readonly Move[]): string => (moves.length ? moves.map((m) => m.target + SHORT[m.way] + (m.way === 'to' ? m.to ?? '' : '')).sort().join(' ') : '?');
