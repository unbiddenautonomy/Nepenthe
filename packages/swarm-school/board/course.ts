/**
 * The runs over hurdles and under bars that the Board shows: each house creature at its own weight, in a whole lesson on
 * a course. Every champion is examined with its eyes open and with its eyes shut. And every swarm is taught a second
 * time with nothing in its way, so that a reader can see what the course adds to a walk.
 */
import { MAIN } from '../core/engine.ts';
import { passes, type Exam } from '../core/exam.ts';
import { HURDLES } from '../core/hurdles.ts';
import { house, likeAnAnimal } from '../zoo/house.ts';
import { LESSON } from '../zoo/lesson.ts';
import { SEEDS, type Group } from './plan.ts';

export const courseGroup = (body: string): string => `${body}_${likeAnAnimal(body).weight}_course`;
export const COURSE_GROUPS: readonly Group[] = house.map((body) => ({ id: courseGroup(body.id), body, method: MAIN, brain: 'network', n: LESSON.n, generations: HURDLES.lesson.generations, untilPassed: false, floors: false, limits: likeAnAnimal(body.id), sees: true }));
/** The Board's seeds. Every number of the course was chosen on others. */
export const COURSE_SEEDS = SEEDS;

/** The champions that take the exam: one after each trial of the course, and the last. A whole exam walks about as far as a generation does. */
export const COURSE_EVERY = HURDLES.ladder.every;
export const examinesOf = (generations: number) => (g: number): boolean => g % COURSE_EVERY === 0 || g === generations;

/** How high a hurdle a champion got over in its exam and how low a bar it got under, on average and in its own heights. */
export type Past = [climbs: number, ducks: number];
/** What one run left behind. Each is a line of `board/course/<group>.jsonl`. */
export interface CourseRecord {
  v: number; spec: string; group: string; seed: number;
  /** The champion's exam after every fifth generation. */
  climbs: number[]; ducks: number[];
  /** The first of those whose champion is good at both. */
  reached: number | null;
  /** How high the hurdles were in the last generation and how low the bars, in the creature's own heights. */
  level: [up: number, under: number];
  /** What the last champion came to with its eyes shut, and with its brain in 8 bits. Then that of the same swarm when nothing ever stood in its way, after as many generations. */
  shut: Past; eight: Past; walked: Past;
  /** As on the Board: a fingerprint of the numbers above and of the last brain's bits, then where it was made and how long it took. */
  hash: string; node: string; on: string; seconds: number;
}
/** What the exam says of two such heights. */
export const crosses = ([climbs, ducks]: Past): boolean => passes({ upright: 0, lengths: 0, past: { climbs, ducks } });
export const pastIn = ({ past }: Exam): Past => [past!.climbs, past!.ducks];
export const topOf = ({ climbs, ducks }: Pick<CourseRecord, 'climbs' | 'ducks'>): Past => [climbs.at(-1)!, ducks.at(-1)!];

/** What the middle one of a creature's twenty swarms came to, as `zoo/climbers.json` keeps it. */
export function settleClimber(records: readonly CourseRecord[], body: string): { climbs: number; ducks: number } {
  const ends = records.filter((r) => r.group === courseGroup(body)).map(topOf), middle = (k: 0 | 1) => { const all = ends.map((end) => end[k]).sort((a, b) => a - b), half = all.length / 2; return Number(((all[Math.ceil(half) - 1]! + all[Math.floor(half)]!) / 2).toFixed(2)); };
  return { climbs: middle(0), ducks: middle(1) };
}
