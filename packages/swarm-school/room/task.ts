/** What a lesson asks of its creatures, and every word that is another one for it. */
import { COURSE_EXAM_IS, EXAM_IS } from '../core/exam.ts';
import climbers from '../zoo/climbers.json' with { type: 'json' };

/** To walk, or to get past hurdles and bars. */
export type Task = 'walk' | 'course';
/** Whether a creature needs eyes for it, besides the senses of its own body. */
export const sensesFor = (task: Task): { sees: boolean } => ({ sees: task === 'course' });

/** What the middle one of each house creature's swarms came to on a course. `npm run board` settled it. */
const CLIMBERS: Readonly<Record<string, { climbs: number; ducks: number }>> = climbers;
/** What the panel of its world says under the switch. */
export function triedWords(id: string): string {
  const percent = (share: number) => `${Math.round(100 * share)}%`, past = CLIMBERS[id];
  return past ? `The middle one of this creature's swarms climbs ${percent(past.climbs)} of its height and ducks to ${percent(past.ducks)}.` : 'Nobody has tried this with a creature like yours.';
}

export interface Words {
  /** What it learns to do, and what a champion does that has passed its exam. */
  learns: string; does: string;
  /** How long a test lasts, in seconds. */
  long: string;
  /** Over the graph of the exam, and what the exam is. */
  exam: string; is: string;
}
export const WORDS: Readonly<Record<Task, Words>> = {
  walk: { learns: 'walk', does: 'is a good walker', long: 'eight', exam: 'The exam, in body lengths ', is: EXAM_IS },
  course: { learns: 'climb and duck', does: 'is good at hurdles and bars', long: 'six', exam: 'The exam: how high it climbs, and how low it ducks in grey, in % of its height ', is: COURSE_EXAM_IS },
};
