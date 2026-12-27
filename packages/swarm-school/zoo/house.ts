/**
 * The house creatures. Each is our own drawing on the 16 by 16 grid, and each passed the zoo's rule in
 * `tools/swarm/results/learning-check.json`.
 */
import type { Body } from '../core/body.ts';
import { FREE, STOPS, type Limits } from '../core/world.ts';
import { dog } from './dog.ts';
import settled from './settled.json' with { type: 'json' };

/** `"0-1 1-2"` joins points 0 and 1, then 1 and 2, by muscles. */
export const draw = (id: string, name: string, points: readonly (readonly [number, number])[], joins: string): Body => ({ v: 1, id, name, points, springs: listed(joins, 1) });
const listed = (joins: string, muscle: 0 | 1) => joins.trim().split(/\s+/).map((join) => { const [a, b] = join.split('-').map(Number); return [a!, b!, muscle] as const; });
/** One with a skeleton: bones, which are plain springs, and muscles that pull across the joints. */
const boned = (id: string, name: string, points: readonly (readonly [number, number])[], bones: string, muscles: string): Body => ({ v: 1, id, name, points, springs: [...listed(bones, 0), ...listed(muscles, 1)] });

/** The first six, which are muscle all through. The Board's runs were recorded with them. */
export const drawn: readonly Body[] = [
  dog,
  draw('camel', 'Camel', [[0, 0], [4, 0], [8, 0], [12, 0], [1, 4], [5, 4], [9, 4], [13, 4], [3, 7], [11, 7], [7, 6]],
    '0-4 1-5 2-6 3-7 0-5 1-4 2-7 3-6 4-5 5-6 6-7 4-8 5-8 6-9 7-9 5-10 6-10 8-10 9-10'),
  draw('hopper', 'Hopper', [[0, 0], [5, 0], [1, 4], [4, 4], [0, 8], [5, 8], [2, 12]],
    '0-1 0-2 1-3 0-3 1-2 2-3 2-4 3-5 2-5 3-4 4-5 4-6 5-6'),
  draw('stool', 'Stool', [[0, 0], [7, 0], [1, 5], [6, 5], [3, 8]], '0-2 1-3 2-3 0-3 1-2 2-4 3-4 0-1'),
  draw('tent', 'Tent', [[0, 0], [5, 0], [10, 0], [3, 4], [7, 4], [5, 8]], '0-1 1-2 0-3 1-3 1-4 2-4 3-4 3-5 4-5'),
  draw('worm', 'Worm', [[0, 0], [3, 0], [6, 0], [9, 0], [12, 0], [1, 2], [4, 3], [8, 3], [11, 2]],
    '0-1 1-2 2-3 3-4 5-6 6-7 7-8 0-5 1-5 1-6 2-6 2-7 3-7 3-8 4-8'),
];

/** Four legs, each with a knee. Points 0 to 7 are the hip, the shoulder, the rump, the back, the withers, the belly, and two for the neck and the head. Every part of the trunk and the neck is braced twice, because a hard step can turn a single triangle inside out for good. */
const BONES = '0-2 2-3 0-3 0-5 3-5 3-4 4-5 1-5 1-4 4-6 1-6 6-7 1-7 4-7 3-6 2-5 0-4 0-8 8-9 0-10 10-11 1-12 12-13 1-14 14-15', MUSCLES = '3-8 0-9 3-10 0-11 4-12 1-13 4-14 1-15';
/** The six in the room, in the order it offers them. Three are drawn after animals, and those have bones. The other three are muscle all through. */
export const house: readonly Body[] = [
  boned('hound', 'Dog', [[3, 8], [10, 8], [1, 9], [3, 11], [9, 11], [6, 7], [11, 12], [13, 11], [5, 4], [1, 0], [6, 4], [2, 0], [8, 4], [12, 0], [7, 4], [11, 0]], BONES, MUSCLES),
  boned('dromedary', 'Camel', [[3, 9], [11, 9], [1, 10], [5, 14], [10, 12], [7, 8], [13, 10], [15, 13], [5, 5], [1, 0], [6, 5], [2, 0], [9, 5], [13, 0], [8, 5], [12, 0]], BONES, MUSCLES),
  // The hip, the rump, the back, the belly, the shoulder, the head and the tail. Then a knee, a heel and a toe for each leg.
  boned('kangaroo', 'Kangaroo', [[4, 6], [2, 8], [5, 10], [7, 7], [8, 11], [11, 12], [0, 5], [8, 4], [4, 0], [9, 0], [7, 3], [3, 0], [8, 0]],
    '0-1 1-2 0-2 0-3 2-3 2-4 3-4 4-5 3-5 1-6 0-6 1-3 2-5 2-6 0-7 7-8 8-9 0-10 10-11 11-12', '2-7 0-8 7-9 2-10 0-11 10-12'),
  ...drawn.slice(3),
];
/** Whether some of its springs are bones. Those creatures live like an animal from the start, because the thick air of the room as built holds a leg back that has to swing. */
export const hasBones = (id: string): boolean => house.some((body) => body.id === id && body.springs.some(([, , muscle]) => !muscle));

export interface Settled { weight: number; walked: number; of: number; suits: boolean }
/** The weight that suits each creature's strength, how many of its swarms learned to walk with it, and whether that is enough of them. `npm run board` settled all of it. No creature gets a weight for its name. */
export const SETTLED: Readonly<Record<string, Settled>> = settled;
/** The room's second setting: energy that comes back, a body that a fall ends, its own weight, thin air, and joints that rub. A drawn creature starts light. */
export const likeAnAnimal = (id: string): Limits => ({ ...FREE, energy: 1.5, fragility: 1, weight: SETTLED[id]?.weight ?? 12, air: STOPS.air[2], joints: STOPS.joints[2] });
