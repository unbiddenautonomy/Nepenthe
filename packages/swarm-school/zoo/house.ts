/** The house creatures. Each is our own drawing on the 16 by 16 grid. Which of them learn to walk well, and how often, the Board tells. */
import type { Body } from '../core/body.ts';

type Points = readonly (readonly [number, number])[];
/** `"0-1 1-2"` joins points 0 and 1, then 1 and 2. */
const listed = (joins: string, muscle: 0 | 1) => joins.trim().split(/\s+/).map((join) => { const [a, b] = join.split('-').map(Number); return [a!, b!, muscle] as const; });
/** One that is muscle all through. */
export const draw = (id: string, name: string, points: Points, joins: string): Body => ({ v: 1, id, name, points, springs: listed(joins, 1) });
/**
 * An animal: bones, and muscles that pull across the joints. `trunk` holds the points in the middle of the body, from 0
 * on, and `legs` those of the limbs on its near side, which are numbered after them. Its far limbs stand in the same
 * places. Whatever joins a near limb to something joins the far one to the same. `mass` has a weight for each of the
 * points named here.
 */
export function animal(id: string, name: string, trunk: Points, legs: Points, bones: string, muscles: string, mass?: readonly number[]): Body {
  const first = trunk.length, far = (p: number) => (p < first ? p : p + legs.length), both = (joins: string, muscle: 0 | 1) => { const near = listed(joins, muscle); return [...near, ...near.filter(([a, b]) => a >= first || b >= first).map(([a, b]) => [far(a), far(b), muscle] as const)]; };
  return { v: 1, id, name, points: [...trunk, ...legs, ...legs], springs: [...both(bones, 0), ...both(muscles, 1)], ...(mass && { mass: [...mass, ...mass.slice(first)] }) };
}

/**
 * Those with four legs share a plan. Points 0 to 4 are the hip, the chest, the rump, the withers and the belly. A leg of
 * a mammal has three parts that move. Behind they are the thigh, the shank and the foot, with the heel off the floor. In
 * front they are the shoulder blade, which turns at the withers, the upper arm and the forearm. See "Basic limb
 * kinematics of small therian mammals" (Fischer and others, 2002).
 */
export const TRUNK = '0-2 2-3 0-3 0-4 3-4 1-4 1-3 0-1 2-4';
/** A body with a skeleton that is written out in full. */
const boned = (id: string, name: string, points: Points, bones: string, muscles: string, mass?: readonly number[]): Body => ({ v: 1, id, name, points, springs: [...listed(bones, 0), ...listed(muscles, 1)], ...(mass && { mass }) });
/**
 * The dog and the camel. Points 0 to 7 are the hip, the shoulder, the seat, the rump, the withers, the belly, and two
 * for the neck and the head. Each leg has a knee and no heel. Hip and shoulder are joined as well, because without that
 * bone a hard step folds the shoulder inwards. Of each leg's two muscles one swings it, from the belly to the knee, and
 * the other lifts the paw. With a heel, a shoulder blade and more muscles the dog walked in 2 lessons of 6, and like
 * this in all 6. That dog is in `tools/swarm/candidates.ts`, until it walks as well.
 */
const BONES = '0-2 2-3 0-3 0-5 3-5 3-4 4-5 1-5 1-4 4-6 1-6 6-7 1-7 4-7 3-6 2-5 0-4 0-1 0-8 8-9 0-10 10-11 1-12 12-13 1-14 14-15', MUSCLES = '5-8 0-9 5-10 0-11 5-12 1-13 5-14 1-15';
/**
 * What each part of a dog weighs, in thousandths of the whole dog. The legs are from "Inertial properties of the
 * German Shepherd Dog" (PLoS ONE, 2018), for which six dogs were weighed part by part. The trunk and the head are spread
 * over their points. The other animals have the same flesh all over.
 */
const DOG = [115, 164, 40, 70, 160, 160, 46, 77, 30, 16, 30, 16, 19, 14, 19, 14];
/** The animals, and three simple bodies that are muscle all through. The room offers them in this order. */
export const house: readonly Body[] = [
  boned('hound', 'Dog', [[2, 8], [9, 8], [0, 9], [2, 11], [9, 11], [6, 7], [11, 12], [13, 11], [4, 4], [2, 0], [4, 4], [2, 0], [8, 4], [9, 0], [8, 4], [9, 0]], BONES, MUSCLES, DOG),
  boned('dromedary', 'Camel', [[2, 9], [10, 9], [0, 10], [4, 14], [9, 12], [6, 8], [12, 10], [14, 13], [4, 5], [2, 0], [4, 5], [2, 0], [9, 5], [10, 0], [9, 5], [10, 0]], BONES, MUSCLES),
  // The hip, the rump, the back, the belly, the shoulder, the head and the tail. Then a knee, a heel and a toe for each leg.
  boned('kangaroo', 'Kangaroo', [[4, 6], [2, 8], [5, 10], [7, 7], [8, 11], [11, 12], [0, 5], [8, 4], [4, 0], [9, 0], [8, 4], [4, 0], [9, 0]],
    '0-1 1-2 0-2 0-3 2-3 2-4 3-4 4-5 3-5 1-6 0-6 1-3 2-5 2-6 0-7 7-8 8-9 0-10 10-11 11-12', '2-7 0-8 7-9 2-10 0-11 10-12'),
  // 5 and 6 are the head, 7 and 8 the trunk that hangs from it, and 9 is the tail. It walks on straight legs, with its heel near the floor.
  animal('elephant', 'Elephant', [[3, 8], [9, 8], [1, 10], [9, 13], [6, 6], [12, 14], [13, 9], [14, 6], [14, 3], [0, 6]], [[4, 4], [3, 0], [11, 7], [9, 4], [10, 0]],
    `${TRUNK} 3-5 1-5 5-6 1-6 3-6 6-7 7-8 2-9 0-10 10-11 3-12 12-13 13-14`, '0-9 5-7 6-8 4-10 2-11 4-12 3-13 12-14'),
  // 5 and 6 are the head on its long neck, and 7 is the tail.
  animal('giraffe', 'Giraffe', [[3, 8], [8, 8], [1, 9], [8, 10], [5, 7], [11, 15], [13, 14], [0, 7]], [[5, 5], [2, 3], [3, 0], [10, 7], [8, 4], [9, 0]],
    `${TRUNK} 3-5 1-5 5-6 3-6 1-6 2-7 0-8 8-9 9-10 3-11 11-12 12-13`, '0-7 1-8 0-9 8-10 4-11 4-12 11-13'),
  // The hip, the breast, the tail, the back, the neck and two for the head. Then a knee, a heel, the ball of the foot and a toe.
  animal('ostrich', 'Ostrich', [[4, 8], [9, 8], [1, 10], [5, 11], [10, 11], [10, 15], [12, 15]], [[8, 7], [4, 4], [5, 0], [10, 0]],
    '0-1 0-2 0-3 1-3 2-3 1-4 3-4 4-5 3-5 5-6 4-6 1-5 0-7 7-8 8-9 9-10', '4-7 2-7 0-8 7-9 7-10'),
  // The tail, the back, the shield, the head and two under the belly. Then a knee and a foot for the hind, the fore and the middle leg.
  animal('beetle', 'Beetle', [[1, 5], [5, 7], [10, 7], [14, 5], [5, 3], [10, 3]], [[3, 5], [1, 0], [12, 4], [14, 0], [8, 5], [8, 0]],
    '0-1 1-2 2-3 0-4 4-5 5-3 1-4 2-5 1-5 2-4 4-6 6-7 5-8 8-9 4-10 10-11', '1-6 4-7 2-8 5-9 1-10 5-11'),
  // The hip, the belly, the back, the chest and two for the head. Then a knee, a heel, a toe, an elbow and a hand.
  animal('person', 'Person', [[5, 9], [7, 10], [5, 13], [7, 13], [6, 15], [8, 14]], [[7, 5], [4, 0], [8, 0], [4, 10], [6, 9]],
    '0-1 0-2 1-2 1-3 2-3 0-3 3-4 2-4 3-5 4-5 0-6 6-7 7-8 2-9 9-10', '3-6 2-6 1-7 6-8 3-9 2-10'),
  draw('stool', 'Stool', [[0, 0], [7, 0], [1, 5], [6, 5], [3, 8]], '0-2 1-3 2-3 0-3 1-2 2-4 3-4 0-1'),
  draw('tent', 'Tent', [[0, 0], [5, 0], [10, 0], [3, 4], [7, 4], [5, 8]], '0-1 1-2 0-3 1-3 1-4 2-4 3-4 3-5 4-5'),
  draw('worm', 'Worm', [[0, 0], [3, 0], [6, 0], [9, 0], [12, 0], [1, 2], [4, 3], [8, 3], [11, 2]],
    '0-1 1-2 2-3 3-4 5-6 6-7 7-8 0-5 1-5 1-6 2-6 2-7 3-7 3-8 4-8'),
];
