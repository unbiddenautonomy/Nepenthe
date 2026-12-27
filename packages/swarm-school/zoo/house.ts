/**
 * The six house creatures, in the order the room offers them. Each is our own drawing on the 16 by 16 grid, and each
 * passed the zoo's rule in `tools/swarm/results/learning-check.json`. They were chosen from the eleven that passed
 * because each has a gait of its own that the eye can follow.
 */
import type { Body } from '../core/body.ts';
import type { Limits } from '../core/world.ts';
import { dog } from './dog.ts';
import settled from './settled.json' with { type: 'json' };

/** `"0-1 1-2"` joins points 0 and 1, then 1 and 2, by muscles. */
export const draw = (id: string, name: string, points: readonly (readonly [number, number])[], joins: string): Body => ({
  v: 1, id, name, points, springs: joins.trim().split(/\s+/).map((join) => { const [a, b] = join.split('-').map(Number); return [a!, b!, 1] as const; }),
});

export const house: readonly Body[] = [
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

export interface Settled { weight: number; walked: number; of: number; suits: boolean }
/** The weight that suits each creature's strength, how many of its swarms learned to walk with it, and whether that is enough of them. `npm run board` settled all of it. No creature gets a weight for its name. */
export const SETTLED: Readonly<Record<string, Settled>> = settled;
/** The room's second setting: some food, a body that a fall ends, and its own weight. A drawn creature starts light. */
export const likeAnAnimal = (id: string): Limits => ({ food: 8, fragility: 1, weight: SETTLED[id]?.weight ?? 12, shoves: false });
