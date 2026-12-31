/** The creatures of the house, three animals that may take the place of theirs, two that wait until they walk, and six more that never were in it. The checks use some of them, because nothing in the room was set with them in mind. */
import type { Body } from '../../packages/swarm-school/core/body.ts';
import { animal, draw, house, TRUNK } from '../../packages/swarm-school/zoo/house.ts';

/**
 * What each part of a dog weighs, in thousandths of the whole dog, for the points of the trunk and then for one leg of
 * each pair. What is below the hip and below the shoulder is from "Inertial properties of the German Shepherd Dog"
 * (PLoS ONE, 2018), for which six dogs were weighed part by part. The shoulder blade is a guess, and so is how the
 * trunk and the head are spread over their points. The other animals have the same flesh all over.
 */
const JOINTED = [125, 150, 85, 110, 160, 50, 72, 12, 32, 13, 7, 36, 18, 12];

export const candidates: readonly Body[] = [
  ...house,
  // 5 and 6 are the head, and 7 is the tail.
  animal('hound-jointed', 'Dog with heels', [[3, 8], [10, 8], [2, 10], [9, 11], [6, 7], [13, 13], [15, 12], [0, 6]], [[5, 5], [2, 3], [3, 0], [11, 8], [9, 4], [10, 0]],
    `${TRUNK} 3-5 1-5 5-6 1-6 2-7 0-8 8-9 9-10 3-11 11-12 12-13`, '0-7 1-8 2-9 8-10 4-11 4-12 11-13', JOINTED),
  // 5 is the hump, 6 and 7 are the head, and 8 is the tail.
  animal('dromedary-jointed', 'Camel with heels', [[3, 10], [10, 9], [2, 11], [9, 12], [6, 8], [6, 14], [14, 14], [15, 13], [1, 8]], [[5, 7], [3, 3], [3, 0], [11, 8], [8, 5], [11, 0]],
    `${TRUNK} 2-5 3-5 3-6 1-6 6-7 3-7 1-7 2-8 0-9 9-10 10-11 3-12 12-13 13-14`, '0-8 1-9 2-10 9-11 4-12 4-13 12-14'),
  // The hip, the rump, the back, the belly, the shoulder, two for the head and two for the tail. Then a knee, a heel, a toe, an elbow and a hand.
  animal('kangaroo-jointed', 'Kangaroo with arms', [[4, 6], [2, 8], [5, 10], [7, 7], [8, 11], [11, 12], [13, 11], [1, 5], [0, 3]], [[8, 4], [3, 0], [9, 0], [9, 9], [10, 7]],
    '0-1 1-2 0-2 0-3 2-3 2-4 3-4 4-5 3-5 1-3 2-5 5-6 4-6 1-7 0-7 7-8 0-9 9-10 10-11 4-12 12-13', '1-8 2-9 0-10 9-11 3-12 4-13'),
  // These two were in the room for an evening. The ostrich hops on both feet in every lesson, and the person fails half of its lessons.
  // The hip, the breast, the tail, the back, the neck and two for the head. Then a knee, a heel, the ball of the foot and a toe.
  animal('ostrich', 'Ostrich', [[4, 8], [9, 8], [1, 10], [5, 11], [10, 11], [10, 15], [12, 15]], [[8, 7], [4, 4], [5, 0], [10, 0]],
    '0-1 0-2 0-3 1-3 2-3 1-4 3-4 4-5 3-5 5-6 4-6 1-5 0-7 7-8 8-9 9-10', '4-7 2-7 0-8 7-9 7-10'),
  // The hip, the belly, the back, the chest and two for the head. Then a knee, a heel, a toe, an elbow and a hand.
  animal('person', 'Person', [[5, 9], [7, 10], [5, 13], [7, 13], [6, 15], [8, 14]], [[7, 5], [4, 0], [8, 0], [4, 10], [6, 9]],
    '0-1 0-2 1-2 1-3 2-3 0-3 3-4 2-4 3-5 4-5 0-6 6-7 7-8 2-9 9-10', '3-6 2-6 1-7 6-8 3-9 2-10'),
  draw('wheel', 'Wheel', [[4, 0], [8, 2], [10, 5], [8, 8], [4, 10], [1, 8], [0, 5], [1, 2], [5, 5]],
    '0-1 1-2 2-3 3-4 4-5 5-6 6-7 7-0 0-8 1-8 2-8 3-8 4-8 5-8 6-8 7-8'),
  draw('crab', 'Crab', [[0, 0], [3, 1], [12, 1], [15, 0], [2, 5], [5, 4], [10, 4], [13, 5], [7, 2], [7, 7]],
    '0-4 0-5 1-4 1-5 4-5 2-6 2-7 3-6 3-7 6-7 5-8 6-8 5-6 4-9 5-9 6-9 7-9 8-9'),
  draw('kite', 'Kite', [[0, 0], [6, 0], [12, 0], [3, 5], [9, 5], [6, 10]], '0-1 1-2 0-3 1-3 1-4 2-4 3-4 3-5 4-5 1-5'),
  draw('arch', 'Arch', [[0, 0], [3, 0], [9, 0], [12, 0], [1, 4], [4, 4], [8, 4], [11, 4], [3, 8], [9, 8], [6, 6]],
    '0-1 2-3 0-4 1-5 0-5 1-4 4-5 2-6 3-7 2-7 3-6 6-7 4-8 5-8 6-9 7-9 5-10 6-10 8-10 9-10 8-9'),
  draw('tower', 'Tower', [[0, 0], [4, 0], [0, 4], [4, 4], [0, 8], [4, 8]], '0-1 0-2 1-3 0-3 1-2 2-3 2-4 3-5 2-5 3-4 4-5'),
  draw('snake', 'Snake', [[0, 0], [2, 2], [4, 0], [6, 2], [8, 0], [10, 2], [12, 0], [14, 2]], '0-1 1-2 2-3 3-4 4-5 5-6 6-7 0-2 2-4 4-6 1-3 3-5 5-7'),
];
