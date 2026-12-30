/** Bodies: points on a small grid, springs between them, and the springs that are muscles. */
import { fleshOf, twinsOf, weighed } from './flesh.ts';
import { HURDLES } from './hurdles.ts';
import { f32 } from './maths.ts';
import { INPUTS_A_POINT, METRONOME, SPEC } from './spec.ts';

/** A spring joins two points, and the 1 makes it a muscle. Points are whole cells, x then y. */
export interface Body {
  v: 1; id: string; name: string; points: readonly (readonly [number, number])[]; springs: readonly (readonly [number, number, 0 | 1])[];
  /** What each point weighs, in whole numbers from 1 to 255 whose size against each other is all that counts. Without it the body has the same flesh all over. */
  mass?: readonly number[];
}

export const PROBLEMS = {
  points: `A body needs ${SPEC.body.fewestPoints} to ${SPEC.body.mostPoints} points.`,
  'off-grid': 'Every point sits on a cell of the grid.',
  'shared-cell': 'Two points share a cell. Only a near leg and its far twin may.',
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
  // The near leg and the far one of a pair may stand in the same place.
  if (new Set(points.map(([x, y]) => y * grid + x)).size < points.length) { const twin = found.size ? points.map((_, i) => i) : twinsOf({ points, springs }); if (points.some(([x, y], p) => points.some(([u, v], q) => q !== p && u === x && v === y && twin[p] !== q))) found.add('shared-cell'); }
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
  /** What each point weighs. The points weigh 1 on average. Then one over that. */
  mass: Float32Array; light: Float32Array;
  /** The other point of each one's pair, or the point itself. */
  twin: Uint8Array;
  /**
   * The left and the right half of a brain are the same. Each half drives the muscles of its own side, so a brain has
   * one output for a pair of muscles: `voice` says which one drives a muscle, and `side` is 1 for the far one of a pair.
   */
  voices: number; voice: Uint8Array; side: Uint8Array;
  /** The points that touch the floor at rest, from hind to fore. Each one feels whether it stands on something. */
  feet: Uint8Array;
  /** Where each sense is felt on the other side: the same sense of the twin. */
  mirror: Uint8Array;
  /** Whether it can see what stands in its way, which takes three more senses. See hurdles.ts. */
  sees: boolean;
  /** How many of the last senses have a scale of their own: its eyes. They are of the right size as they come, and they never move for a whole part of a lesson. On the scale of what a champion has felt so far, the first time that such a sense moved it would be blown up a hundred times. */
  own: number;
  /** Body length, and the centre's x at rest. A creature that never moved is exactly 0 body lengths away. Then how high its hip is, which its pace and its beat follow from. */
  length: number; startX: number; hip: number;
  x: Float32Array; y: Float32Array;
  a: Uint8Array; b: Uint8Array;
  /** Each spring's length at rest, how much longer a muscle gets when it is pulled all the way, and how stiff the spring is. */
  rest: Float32Array; reach: Float32Array; stiff: Float32Array;
  /** Every triangle of bones: its three points, and which way round they lie. One that has turned inside out is a broken body. */
  triangles: Uint8Array; round: Int8Array;
  /** Which muscle each spring is, or -1. Muscles are numbered in spring order. */
  muscle: Int8Array;
}

/**
 * How long a body is, and how high its hip. A leg is a chain of bones that goes up from the floor to where the trunk
 * begins, which is the first bone that is in a triangle, and the hip is as high as the legs are on average. A body
 * without such a leg has its hip at two thirds of its height.
 */
export function sizeOf({ points, springs }: Pick<Body, 'points' | 'springs'>): { length: number; hip: number } {
  const { cell } = SPEC.floor, ys = points.map((p) => p[1]), low = Math.min(...ys), tall = f32((Math.max(...ys) - low) * cell), next = points.map((): number[] => []); for (const [a, b, muscle] of springs) if (!muscle) { next[a]!.push(b); next[b]!.push(a); }
  const trunk = next.map((to) => to.some((q) => to.some((r) => next[q]!.includes(r)))), roots = points.flatMap(([, y], foot) => {
    if (y > low || trunk[foot]) return [];
    for (let at = foot, from = -1; ;) { const on = next[at]!.filter((p) => p !== from); if (trunk[at]) return [points[at]![1] - low]; if (on.length !== 1) return []; from = at; at = on[0]!; }
  });
  return { length: f32(spanOf(points) * cell), hip: roots.length ? f32((roots.reduce((n, y) => n + y, 0) / roots.length) * cell) : f32(tall * SPEC.body.hip) };
}

/** `allowed` lets a body break a rule, for the exploit gallery and for nothing else. */
export function frameOf(body: Body, allowed: readonly Problem[] = [], sees = false): Frame {
  const problems = problemsWith(body).filter((p) => !allowed.includes(p));
  if (problems.length) throw new Error(`${body.name}: ${problems.map((p) => PROBLEMS[p]).join(' ')}`);
  const cell = SPEC.floor.cell, points = body.points.length, springs = body.springs.length;
  const middle = body.points.reduce((n, p) => n + p[0], 0) / points, lowest = Math.min(...body.points.map((p) => p[1]));
  const x = Float32Array.from(body.points, (p) => (p[0] - middle) * cell), y = Float32Array.from(body.points, (p) => (p[1] - lowest) * cell);
  const own = sees ? HURDLES.senses : 0, twin = Uint8Array.from(twinsOf(body)); let muscles = 0, voices = 0;
  const muscle = Int8Array.from(body.springs, (s) => (s[2] ? muscles++ : -1)), strung = body.springs.flatMap(([a, b, is], s) => (is ? [{ a, b, s }] : []));
  const pair = strung.map(({ a, b }, m) => { const i = strung.findIndex((o) => (o.a === twin[a] && o.b === twin[b]) || (o.a === twin[b] && o.b === twin[a])); return i < 0 ? m : i; });
  const side = Uint8Array.from(pair, (other, m) => Number(other < m)), voice = new Uint8Array(muscles); pair.forEach((other, m) => { voice[m] = other < m ? voice[other]! : voices++; });
  const mass = Float32Array.from(weighed(body.mass ?? fleshOf(body), body.springs));
  const feet = Uint8Array.from([...y.keys()].filter((p) => y[p] === 0).sort((a, b) => x[a]! - x[b]! || a - b)), touch = INPUTS_A_POINT * points, senses = touch + feet.length + own;
  const mirror = Uint8Array.from({ length: senses }, (_, k) => (k < touch ? INPUTS_A_POINT * twin[Math.floor(k / INPUTS_A_POINT)]! + (k % INPUTS_A_POINT) : k < touch + feet.length ? touch + feet.indexOf(twin[feet[k - touch]!]!) : k));
  const rest = Float32Array.from(body.springs, ([a, b]) => {
    const dx = (body.points[a]![0] - body.points[b]![0]) * cell, dy = (body.points[a]![1] - body.points[b]![1]) * cell;
    return Math.sqrt(dx * dx + dy * dy);
  });
  const bones = new Set(body.springs.flatMap(([a, b, is]) => (is ? [] : [a * 256 + b, b * 256 + a]))), triangles: number[] = [], round: number[] = [];
  for (let p = 0; p < points; p++) for (let q = p + 1; q < points; q++) for (let r = q + 1; r < points; r++) {
    const [px, py] = body.points[p]!, [qx, qy] = body.points[q]!, [rx, ry] = body.points[r]!, turn = (qx - px) * (ry - py) - (qy - py) * (rx - px);
    if (turn && bones.has(p * 256 + q) && bones.has(q * 256 + r) && bones.has(p * 256 + r)) { triangles.push(p, q, r); round.push(turn > 0 ? 1 : -1); }
  }
  const { bone, muscle: strong, stroke, most, gravity } = SPEC.world, { length, hip } = sizeOf(body), centre = (of: Float32Array) => { let sum = 0; for (let p = 0; p < points; p++) sum = f32(sum + f32(mass[p]! * of[p]!)); return f32(sum / points); };
  return {
    body, points, springs, muscles, sees, own, inputs: METRONOME + senses, mass, light: mass.map((m) => 1 / m), twin, voices, voice, side, feet, mirror,
    length, startX: centre(x), hip, x, y, muscle, triangles: Uint8Array.from(triangles), round: Int8Array.from(round),
    a: Uint8Array.from(body.springs, (s) => s[0]), b: Uint8Array.from(body.springs, (s) => s[1]),
    rest, reach: rest.map((long, s) => (body.springs[s]![2] ? Math.min(most * long, stroke * length * Math.sqrt(length / long)) : 0)), stiff: rest.map((long, s) => (body.springs[s]![2] ? (strong * points * gravity * long) / (length * length) : bone)),
  };
}
