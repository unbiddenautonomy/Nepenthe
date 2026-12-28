/** What a lesson asks of its creatures, who may be asked, and every word that is another one for it. */
import { COURSE_EXAM_IS, EXAM_IS, FOOD_EXAM_IS } from '../core/exam.ts';
import climbers from '../zoo/climbers.json' with { type: 'json' };
import eaters from '../zoo/eaters.json' with { type: 'json' };

/** To walk, to live on the food it finds, or to get past hurdles and bars. */
export type Task = 'walk' | 'food' | 'course';
/** The senses that a creature needs for it, besides those of its own body. */
export const sensesFor = (task: Task): { eats: boolean; sees: boolean } => ({ eats: task === 'food', sees: task === 'course' });

/** How many of each house creature's swarms learned to find their food, and what they came to on a course. `npm run board` settled both. */
const EATERS: Readonly<Record<string, { good: number; of: number; suits: boolean }>> = eaters, CLIMBERS: Readonly<Record<string, { climbs: number; ducks: number }>> = climbers;
/** A drawn creature may always try, and a course teaches every creature something. */
export const canDo = (task: Task, id: string): boolean => (task === 'food' ? (EATERS[id]?.suits ?? true) : true);
/** What the panel of its world says under the switch. */
export function triedWords(task: 'food' | 'course', name: string, id: string): string {
  const percent = (share: number) => `${Math.round(100 * share)}%`, past = CLIMBERS[id], known = EATERS[id], tried = known && `${known.good} of ${known.of} swarms of this creature learned to find their food`;
  if (task === 'course' && past) return `The middle one of this creature's swarms climbs ${percent(past.climbs)} of its height and ducks to ${percent(past.ducks)}.`;
  return task === 'course' || !known ? 'Nobody has tried this with a creature like yours.' : known.suits ? `${tried}.` : `The ${name} cannot do this yet: only ${tried}.`;
}

export interface Words {
  /** What it learns to do, and what a champion does that has passed its exam. */
  learns: string; does: string;
  /** How long a test lasts at first, in seconds. */
  long: string;
  /** Over the chart of the test, over the graph of the exam and over that of the test. Then what the exam is. */
  test: string; exam: string; curve: string; is: string;
}
const HOW_FAR = { test: 'How far they got in this test, in body lengths', curve: 'The test, in body lengths' } as const;
export const WORDS: Readonly<Record<Task, Words>> = {
  walk: { learns: 'walk', does: 'is a good walker', long: 'eight', ...HOW_FAR, exam: 'The exam, in body lengths ', is: EXAM_IS },
  food: { learns: 'find its food', does: 'finds its food', long: 'eight', test: 'What their runs were worth, in body lengths', exam: 'The exam: food behind it that it takes, and food ahead in grey ', curve: 'What a run was worth, in body lengths', is: FOOD_EXAM_IS },
  course: { learns: 'climb and duck', does: 'is good at hurdles and bars', long: 'six', ...HOW_FAR, exam: 'The exam: how high it climbs, and how low it ducks in grey, in % of its height ', is: COURSE_EXAM_IS },
};
