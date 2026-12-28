/** Bodies: points on a small grid, springs between them, and the springs that are muscles. */
import { FOOD } from './food.ts';
import { HURDLES } from './hurdles.ts';
import { f32 } from './maths.ts';
import { INPUTS_A_POINT, METRONOME, SPEC } from './spec.ts';

/** A spring joins two points, and the 1 makes it a muscle. Points are whole cells, x then y. */
export interface Body { v: 1; id: string; name: string; points: readonly (readonly [number, number])[]; springs: readonly (readonly [number, number, 0 | 1])[] }

export const PROBLEMS = {
  points: `A body needs ${SPEC.body.fewestPoints} to ${SPEC.body.mostPoints} points.`,
  'off-grid': 'Every point sits on a cell of the grid.',
  'shared-cell': 'Two points share a cell.',
  springs: `A body has at most ${SPEC.body.mostSprings} springs.`,
  'loose-spring': 'A spring needs two different points.',
  'twin-spring': 'Two springs join the same two points.',
  'no-muscle': 'At least one spring has to be a muscle.',
  crowded: `A point holds at most ${SPEC.body.mostOnAPoint} springs.`,
  'in-pieces': 'The body is in more than one piece.',
  small: `The body has to be at least ${SPEC.body.shortest} cells long or tall.`,
} as const;
export type Problem = keyof typeof PROBLEMS;

const whole = (n: number, below: number) => Number.isInteger(n) && n >= 0 && n < below;

/** Everything wrong with a body, or nothing. The editor and the link reader both ask this. */
export function problemsWith({ points, springs }: Pick<Body, 'points' | 'springs'>): Problem[] {
  const { grid, fewestPoints, mostPoints, mostSprings, mostOnAPoint, shortest } = SPEC.body, found = new Set<Problem>();
  if (points.length < fewestPoints || points.length > mostPoints) found.add('points');
  if (points.some(([x, y]) => !whole(x, grid) || !whole(y, grid))) found.add('off-grid');
  if (new Set(points.map(([x, y]) => y * grid + x)).size < points.length) found.add('shared-cell');
  if (springs.length > mostSprings) found.add('springs');
  const pairs = new Set<number>(), load = points.map(() => 0), joined = points.map((_, i) => i);
  const home = (i: number): number => (joined[i] === i ? i : home(joined[i]!));
  for (const [a, b] of springs) {
    if (!whole(a, points.length) || !whole(b, points.length) || a === b) { found.add('loose-spring'); continue; }
    const pair = Math.min(a, b) * points.length + Math.max(a, b);
    if (pairs.has(pair)) found.add('twin-spring');
    pairs.add(pair); load[a]!++; load[b]!++; joined[home(a)] = home(b);
  }
  if (!springs.some((s) => s[2] === 1)) found.add('no-muscle');
  if (load.some((n) => n > mostOnAPoint)) found.add('crowded');
  if (points.length && new Set(points.map((_, i) => home(i))).size > 1) found.add('in-pieces');
  if (points.length && spanOf(points) < shortest) found.add('small');
  return [...found];
}

/** The larger of the body's width and height, in cells. */
function spanOf(points: Body['points']): number {
  const side = (k: 0 | 1) => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]));
  return Math.max(side(0), side(1));
}

/** A body as the engines need it: at rest, centred on x = 0 with its lowest point on the ground, in 32 bits. */
export interface Frame {
  body: Body;
  points: number; springs: number; muscles: number; inputs: number;
  /** Whether it has to eat, which takes two more senses. See food.ts. */
  eats: boolean;
  /** Whether it can see what stands in its way, which takes three more. See hurdles.ts. */
  sees: boolean;
  /** How many of the last senses have a scale of their own: those two kinds. They are of the right size as they come, and some of them never move for a whole part of a lesson. On the scale of what a champion has felt so far, the first time that such a sense moved it would be blown up a hundred times. */
  own: number;
  /** Body length, and the centre's x at rest. A creature that never moved scores exactly zero. */
  length: number; startX: number;
  x: Float32Array; y: Float32Array;
  a: Uint8Array; b: Uint8Array;
  /** Each spring's length at rest, and how much longer a muscle gets when it is pulled all the way. */
  rest: Float32Array; reach: Float32Array;
  /** Which muscle each spring is, or -1. Muscles are numbered in spring order. */
  muscle: Int8Array;
}

/** `allowed` lets a body break a rule, for the exploit gallery and for nothing else. */
export function frameOf(body: Body, allowed: readonly Problem[] = [], eats = false, sees = false): Frame {
  const problems = problemsWith(body).filter((p) => !allowed.includes(p));
  if (problems.length) throw new Error(`${body.name}: ${problems.map((p) => PROBLEMS[p]).join(' ')}`);
  const cell = SPEC.floor.cell, points = body.points.length, springs = body.springs.length;
  const middle = body.points.reduce((n, p) => n + p[0], 0) / points, lowest = Math.min(...body.points.map((p) => p[1]));
  const x = Float32Array.from(body.points, (p) => (p[0] - middle) * cell), y = Float32Array.from(body.points, (p) => (p[1] - lowest) * cell);
  let muscles = 0, sum = 0; const own = (eats ? FOOD.senses : 0) + (sees ? HURDLES.senses : 0);
  const muscle = Int8Array.from(body.springs, (s) => (s[2] ? muscles++ : -1));
  for (const px of x) sum = f32(sum + px);
  const rest = Float32Array.from(body.springs, ([a, b]) => {
    const dx = (body.points[a]![0] - body.points[b]![0]) * cell, dy = (body.points[a]![1] - body.points[b]![1]) * cell;
    return Math.sqrt(dx * dx + dy * dy);
  });
  return {
    body, points, springs, muscles, eats, sees, own, inputs: METRONOME + INPUTS_A_POINT * points + own,
    length: f32(spanOf(body.points) * cell), startX: f32(sum / points), x, y, muscle,
    a: Uint8Array.from(body.springs, (s) => s[0]), b: Uint8Array.from(body.springs, (s) => s[1]),
    rest, reach: Float32Array.from(rest, (long) => long * f32(SPEC.world.stroke)),
  };
}
