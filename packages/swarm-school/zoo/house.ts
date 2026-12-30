/** The house creatures. Each is our own drawing on the 16 by 16 grid. Which of them learn to walk well, and how often, the Board tells. */
import type { Body } from '../core/body.ts';

type Points = readonly (readonly [number, number])[];
/** `"0-1 1-2"` joins points 0 and 1, then 1 and 2. */
const listed = (joins: string, muscle: 0 | 1) => joins.trim().split(/\s+/).map((join) => { const [a, b] = join.split('-').map(Number); return [a!, b!, muscle] as const; });
/** One that is muscle all through. */
export const draw = (id: string, name: string, points: Points, joins: string): Body => ({ v: 1, id, name, points, springs: listed(joins, 1) });
/** One with a skeleton: bones, and muscles that pull across the joints. */
const boned = (id: string, name: string, points: Points, bones: string, muscles: string, mass?: readonly number[]): Body => ({ v: 1, id, name, points, springs: [...listed(bones, 0), ...listed(muscles, 1)], ...(mass && { mass }) });

/**
 * Four legs, each with a knee. Points 0 to 7 are the hip, the shoulder, the seat, the rump, the withers, the belly, and
 * two for the neck and the head. Hip and shoulder are joined as well, because without that bone a hard step folds the
 * shoulder inwards. Of each leg's two muscles one swings it, from the belly to the knee, and the other lifts the paw.
 */
const BONES = '0-2 2-3 0-3 0-5 3-5 3-4 4-5 1-5 1-4 4-6 1-6 6-7 1-7 4-7 3-6 2-5 0-4 0-1 0-8 8-9 0-10 10-11 1-12 12-13 1-14 14-15', MUSCLES = '5-8 0-9 5-10 0-11 5-12 1-13 5-14 1-15';
/**
 * What each part of a dog weighs, in thousandths of the whole dog. The legs are from "Inertial properties of the
 * German Shepherd Dog" (PLoS ONE, 2018), for which six dogs were weighed part by part. The trunk and the head are spread
 * over their points.
 */
const DOG = [115, 164, 40, 70, 160, 160, 46, 77, 30, 16, 30, 16, 19, 14, 19, 14];
/** The six in the room, in the order it offers them. Three are drawn after animals, and those have bones. The other three are muscle all through. */
export const house: readonly Body[] = [
  boned('hound', 'Dog', [[2, 8], [9, 8], [0, 9], [2, 11], [9, 11], [6, 7], [11, 12], [13, 11], [4, 4], [2, 0], [4, 4], [2, 0], [8, 4], [9, 0], [8, 4], [9, 0]], BONES, MUSCLES, DOG),
  boned('dromedary', 'Camel', [[2, 9], [10, 9], [0, 10], [4, 14], [9, 12], [6, 8], [12, 10], [14, 13], [4, 5], [2, 0], [4, 5], [2, 0], [9, 5], [10, 0], [9, 5], [10, 0]], BONES, MUSCLES),
  // The hip, the rump, the back, the belly, the shoulder, the head and the tail. Then a knee, a heel and a toe for each leg.
  boned('kangaroo', 'Kangaroo', [[4, 6], [2, 8], [5, 10], [7, 7], [8, 11], [11, 12], [0, 5], [8, 4], [4, 0], [9, 0], [8, 4], [4, 0], [9, 0]],
    '0-1 1-2 0-2 0-3 2-3 2-4 3-4 4-5 3-5 1-6 0-6 1-3 2-5 2-6 0-7 7-8 8-9 0-10 10-11 11-12', '2-7 0-8 7-9 2-10 0-11 10-12'),
  draw('stool', 'Stool', [[0, 0], [7, 0], [1, 5], [6, 5], [3, 8]], '0-2 1-3 2-3 0-3 1-2 2-4 3-4 0-1'),
  draw('tent', 'Tent', [[0, 0], [5, 0], [10, 0], [3, 4], [7, 4], [5, 8]], '0-1 1-2 0-3 1-3 1-4 2-4 3-4 3-5 4-5'),
  draw('worm', 'Worm', [[0, 0], [3, 0], [6, 0], [9, 0], [12, 0], [1, 2], [4, 3], [8, 3], [11, 2]],
    '0-1 1-2 2-3 3-4 5-6 6-7 7-8 0-5 1-5 1-6 2-6 2-7 3-7 3-8 4-8'),
];
