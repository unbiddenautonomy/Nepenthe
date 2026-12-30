/** Every run the Board needs. The recorder reads this list, and nothing in it knows where it is recorded. */
import type { Body } from '../core/body.ts';
import type { BrainKind } from '../core/brain.ts';
import { MAIN, type Method } from '../core/engine.ts';
import type { Exam } from '../core/exam.ts';
import type { Floor } from '../core/ground.ts';
import { HOME, type Limits } from '../core/world.ts';
import { house } from '../zoo/house.ts';
import { LESSON } from '../zoo/lesson.ts';

export const BOARD = {
  /** Twenty seeds that no setting was ever chosen on. */
  firstSeed: 1001, seeds: 20,
  /** The swarm and the length of a lesson. The study that chose the settings used the same. */
  n: LESSON.n, generations: LESSON.generations,
  /** How long a flat champion's swarm learns on each other floor. */
  relearn: 20,
  /** The creatures that it is about: three animals, and three that are muscle all through. Those that came to the house later have a lesson and a learning check, and no rows here. */
  creatures: ['hound', 'dromedary', 'kangaroo', 'stool', 'tent', 'worm'],
  floors: [{ kind: 'tilt', degrees: 5 }, { kind: 'tilt', degrees: -5 }, { kind: 'steps' }, { kind: 'gap' }, { kind: 'ice' }] as const satisfies readonly Floor[],
  /** The swarms that are compared for size, on two creatures, and the most generations each may take. The Board's usual size is not run twice. */
  sizes: [{ n: 128, generations: 120 }, { n: 2048, generations: 60 }, { n: 8192, generations: 40 }], sizedOn: ['hound', 'kangaroo'],
} as const;

export const onBoard: readonly Body[] = house.filter(({ id }) => (BOARD.creatures as readonly string[]).includes(id));

/** One line of the plan: twenty runs that differ only in their seed. */
export interface Group {
  id: string; body: Body; method: Method; brain: BrainKind; n: number; generations: number;
  /** Stops at the first generation that leaves a good walker. */
  untilPassed: boolean;
  /** Also scores the champion on every other floor and with an 8-bit brain, and lets it learn on. */
  floors: boolean;
  /** What the creatures live under, and whether they learn on a course. */
  limits: Limits; sees?: boolean;
}
export const groupId = (body: string, method: Method = MAIN, brain: BrainKind = 'network', n: number = BOARD.n): string => [body, method, brain, n].join('_');
const group = (body: Body, method: Method, brain: BrainKind, over: Partial<Group> = {}): Group => {
  const g = { body, method, brain, n: BOARD.n as number, generations: BOARD.generations as number, untilPassed: false, floors: false, limits: HOME, ...over };
  return { id: groupId(body.id, method, brain, g.n), ...g };
};
export const GROUPS: readonly Group[] = [
  ...onBoard.map((b) => group(b, MAIN, 'network', { floors: true })),
  ...onBoard.flatMap((b) => [group(b, 'es', 'network'), group(b, 'random', 'network'), group(b, MAIN, 'one-layer'), group(b, MAIN, 'no-metronome')]),
  ...onBoard.filter((b) => (BOARD.sizedOn as readonly string[]).includes(b.id)).flatMap((b) => BOARD.sizes.map((size) => group(b, MAIN, 'network', { ...size, untilPassed: true }))),
];
export const SEEDS: readonly number[] = Array.from({ length: BOARD.seeds }, (_, i) => BOARD.firstSeed + i);

/** What one run left behind. Each is a line of `board/records/<group>.jsonl`. */
export interface BoardRecord {
  v: number; spec: string; group: string; seed: number;
  /** One value a generation: in the test, the champion's score and the middle of the swarm. In the exam, how far the champion came that the generation left, and on how many starts it stayed up. */
  champion: number[]; median: number[]; lengths: number[]; upright: number[];
  /** The first generation that left a good walker. */
  reached: number | null;
  /** The share of the last champion's points that the world's speed limit held, over one test. */
  clamped: number;
  /** The same champion's exam with its brain in 8 bits. */
  eight?: Exam;
  /** For each other floor: how far the same champion comes in the exam there, then after each generation of learning on. */
  floors?: Record<string, number[]>;
  /** A fingerprint of the numbers above and of the last brain's bits. Two machines that agree on it agreed on every step. */
  hash: string;
  /** Where it was made and how long it took. Neither is part of the fingerprint. */
  node: string; on: string; seconds: number;
}
