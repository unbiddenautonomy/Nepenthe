import type { Answer } from '../contract/xray.ts';
import type { Calls } from './saved.ts';

/** A guess at one of the questions before an X-ray. */
export interface Guess { /** Which option, if any. */ at?: number; sure: boolean }

/** Adds one session's guesses. A question that was let go counts for nothing. */
export function callsAfter(was: Calls, guesses: readonly Guess[], answers: readonly Answer[]): Calls {
  const now: Calls = { sure: [...was.sure], guess: [...was.guess] };
  guesses.forEach(({ at, sure }, i) => { const a = answers[i]; if (at === undefined || !a) return; const c = now[sure ? 'sure' : 'guess']; c[1]++; if (a.right === at) c[0]++; });
  return now;
}
