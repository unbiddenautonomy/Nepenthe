/** Every body drawn for the zoo: the six in it, the three that they replaced, and the six that never were in it. The learning check runs them all. */
import type { Body } from '../../packages/swarm-school/core/body.ts';
import { draw, drawn, house } from '../../packages/swarm-school/zoo/house.ts';

export const candidates: readonly Body[] = [
  ...house, ...drawn.filter((b) => !house.includes(b)),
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
