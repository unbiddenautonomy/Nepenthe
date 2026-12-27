/** The body every speed is measured on: 12 points and 26 springs, all of them muscles, so its brain has 1,290 numbers. */
import type { Body } from '../core/body.ts';

const ACROSS = 6, at = (column: number, row: number) => column * 2 + row;
export const benchBody: Body = {
  v: 1, id: 'bench', name: 'Bench',
  points: Array.from({ length: ACROSS * 2 }, (_, i) => [(i >> 1) * 3, (i & 1) * 3] as const),
  springs: Array.from({ length: ACROSS }, (_, c) => [
    [at(c, 0), at(c, 1), 1] as const,
    ...(c + 1 < ACROSS ? [[at(c, 0), at(c + 1, 0), 1], [at(c, 1), at(c + 1, 1), 1], [at(c, 0), at(c + 1, 1), 1], [at(c, 1), at(c + 1, 0), 1]] as const : []),
  ]).flat(),
};
