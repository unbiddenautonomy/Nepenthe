/** The same twenty episodes for each method, played on two devices and compared by one word. */
import { episodeOf, type Outcome } from './episode.ts';
import type { Episode } from './link.ts';
import { fingerprint } from './rng.ts';
import { checkingLayouts, LESSONS, STEPS, type Method } from './spec.ts';

/** Five checking layouts of each lesson, going round every setting of the steps dial that the method has. */
export function sameEpisodes(method: Method): Episode[] {
  const dial = STEPS[method].filter((k) => k <= 16);
  return LESSONS.flatMap((lesson) => checkingLayouts(lesson, 5).map((layout, i) => episodeOf({ lesson, layout, method, steps: dial[i % dial.length]! })));
}
/** One word for how a list of episodes ended, to the bit. */
export const sameWord = (ends: readonly Outcome[]): string => fingerprint(ends.map((o) => o.fingerprint).join());
