/**
 * Bodies that evolve. Every body gets a brain that has never moved and a lesson of its own, and what counts is how far
 * its champion gets in the exam. There is a place for each of sixteen kinds of body, and each keeps the best of its kind
 * so far. New bodies are changed copies of those. The method is MAP-Elites, by Mouret and Clune (2015).
 *
 * The same seed gives the same bodies, on any number of threads and in whatever order their lessons end.
 */
import { frameOf, problemsWith, type Body } from '../core/body.ts';
import { MAIN, type Setup } from '../core/engine.ts';
import { gradeOf, passes, type Exam } from '../core/exam.ts';
import { groundOf } from '../core/ground.ts';
import { pairKey, stream } from '../core/rng.ts';
import { SPEC, specText } from '../core/spec.ts';
import { HOME } from '../core/world.ts';

export const BREED = {
  /** The lesson of each body. */
  lesson: { n: 256, generations: 60 },
  /** So many bodies start as random tangles. After that each one is a changed copy, of a body picked from what all but the last few before it came to. So a few lessons can run side by side. */
  tangles: 64, behind: 16,
  /** The least and the most cells that a body measures along its longer side, and the longest spring. Without them the smallest body wins, because distance is told in body lengths. */
  size: { least: 8, most: 14 }, spring: 8.5,
  /** Where one shape ends and the next begins: height over width. */
  shapes: [0.45, 0.8, 1.25],
  /** From so many feet on they count as one kind. A body on one foot has no place, because none ever learned to hop. */
  feet: { least: 2, most: 5 },
  /** A random tangle: how many points, how wide and how tall, how many of them are put on the floor, and how many springs it has over what holds it in shape. */
  tangle: { points: [5, 12], wide: [5, 14], tall: [3, 13], low: [1, 3], more: [0, 4] },
  /** A changed copy has one to three changes. How often each kind of change comes, then how far a point may move and how far from another a new one may stand, in cells. */
  change: { most: 3, bone: 0.08, move: 0.37, join: 0.15, cut: 0.15, grow: 0.15, step: 2, near: 3 },
  /** Before a place on the recorded wall is given for good, its body is taught this many times more from new seeds, and so many of those lessons have to make a good walker. */
  again: { lessons: 5, good: 4 },
} as const;
/** Everything that decides how a run goes. Its records carry a fingerprint of it. */
export const breedText = (): string => specText() + JSON.stringify(BREED);

type Point = [number, number]; type Spring = [number, number, 0 | 1];
/** A body on the drawing grid, without a name. */
export type Shape = Pick<Body, 'points' | 'springs'>;

export const SHAPES = ['low', 'long', 'square', 'tall'] as const;
/** The sixteen kinds, row by row as the wall shows them: a shape, and a number of feet. */
export const KINDS: readonly string[] = SHAPES.flatMap((shape) => Array.from({ length: BREED.feet.most - BREED.feet.least + 1 }, (_, i) => `${shape} ${BREED.feet.least + i}`));
const spanOf = (points: Body['points'], k: 0 | 1) => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]));
/** The kind of a body, or null for one that has no place. */
export function kindOf({ points }: Shape): string | null {
  const low = Math.min(...points.map((p) => p[1])), feet = points.filter((p) => p[1] === low).length, tall = spanOf(points, 1) / Math.max(1, spanOf(points, 0)), shape = BREED.shapes.filter((end) => tall >= end).length;
  return feet < BREED.feet.least ? null : `${SHAPES[shape]} ${Math.min(BREED.feet.most, feet)}`;
}
/** Whether a body may take part: one that a visitor could draw, of the right size, that holds its shape and has a place. */
export function takesPart(shape: Shape): boolean {
  const { points, springs } = shape, { size, spring } = BREED; if (problemsWith(shape).length) return false;
  const big = Math.max(spanOf(points, 0), spanOf(points, 1)), long = ([a, b]: Spring | Body['springs'][number]) => { const x = points[a]![0] - points[b]![0], y = points[a]![1] - points[b]![1]; return x * x + y * y; };
  return big >= size.least && big <= size.most && kindOf(shape) !== null && springs.filter((s) => s[2]).length > 1 && springs.length >= Math.min(holds(points.length), SPEC.body.mostSprings) && springs.every((s) => long(s) <= spring * spring);
}
/** The fewest springs that can hold so many points in one shape. */
const holds = (points: number) => 2 * points - 3;

/** Numbers from a seeded stream. */
class Luck {
  #next: () => number; constructor(key: number) { this.#next = stream(key); }
  share(): number { return this.#next(); }
  below(n: number): number { return Math.floor(this.#next() * n); }
  within([from, to]: readonly [number, number]): number { return from + this.below(to - from + 1); }
  pick<T>(from: readonly T[]): T { return from[this.below(from.length)]!; }
}
const byDistance = (points: readonly Point[], [x, y]: Point) => points.map(([px, py], i) => ({ i, far: (px - x) * (px - x) + (py - y) * (py - y) })).sort((a, b) => a.far - b.far || a.i - b.i);

function tangle(luck: Luck): Shape {
  for (;;) {
    const { points: many, wide, tall, low, more } = BREED.tangle, count = luck.within(many), w = luck.within(wide), h = luck.within(tall), points = Array.from({ length: count }, (): Point => [luck.below(w + 1), luck.below(h + 1)]), floor = Math.min(...points.map((p) => p[1]));
    for (let i = luck.within(low); i > 0; i--) luck.pick(points)[1] = floor;
    const pairs = points.flatMap((p, i) => byDistance(points.slice(0, i), p).map(({ i: j, far }) => ({ a: j, b: i, far }))).sort((p, q) => p.far - q.far || p.b - q.b || p.a - q.a), shape = settled({ points, springs: pairs.slice(0, holds(count) + luck.within(more)).map(({ a, b }): Spring => [a, b, 1]) });
    if (takesPart(shape)) return shape;
  }
}
/** Moved to the corner of the grid, so that a body is the same wherever it was drawn. */
function settled({ points, springs }: { points: Point[]; springs: Spring[] }): Shape {
  const left = Math.min(...points.map((p) => p[0])), low = Math.min(...points.map((p) => p[1]));
  return { points: points.map(([x, y]) => [x - left, y - low]), springs };
}
function changed(parent: Shape, luck: Luck): Shape {
  const { most, bone, move, join, cut, grow, step, near } = BREED.change, was = JSON.stringify([parent.points, parent.springs]);
  for (;;) {
    const points = parent.points.map(([x, y]): Point => [x, y]); let springs = parent.springs.map(([a, b, m]): Spring => [a, b, m]);
    for (let i = luck.within([1, most]); i > 0 && points.length > 1 && springs.length; i--) {
      const kind = luck.share(), n = points.length;
      if (kind < bone) { const s = luck.pick(springs); s[2] = s[2] ? 0 : 1; }
      else if (kind < bone + move) { const p = luck.pick(points); p[0] += luck.within([-step, step]); p[1] += luck.within([-step, step]); }
      else if (kind < bone + move + join) springs.push([luck.below(n), luck.below(n), 1]);
      else if (kind < bone + move + join + cut) springs.splice(luck.below(springs.length), 1);
      else if (kind < bone + move + join + cut + grow) { const [x, y] = luck.pick(points), fresh: Point = [x + luck.within([-near, near]), y + luck.within([-near, near])]; for (const { i: j } of byDistance(points, fresh).slice(0, luck.within([2, 3]))) springs.push([j, n, 1]); points.push(fresh); }
      else { const gone = luck.below(n), down = (p: number) => (p > gone ? p - 1 : p); points.splice(gone, 1); springs = springs.filter(([a, b]) => a !== gone && b !== gone).map(([a, b, m]) => [down(a), down(b), m]); }
    }
    if (!points.length) continue;
    const shape = settled({ points, springs }); if (JSON.stringify([shape.points, shape.springs]) !== was && takesPart(shape)) return shape;
  }
}

/** What a lesson came to: the exam of its last champion. A body that shook itself apart, or that never got through the wobble test, has nothing. */
export type Grade = Pick<Exam, 'upright' | 'lengths'>;
/** One body of a run: which one it is, counted from 0, whose changed copy it is, or null for a tangle, and its kind. */
export interface Child extends Shape { at: number; parent: number | null; kind: string }
/** Speed for its size: body lengths, times the square root of its length. In body lengths alone the smallest bodies win, though they are no faster. */
export const worthOf = ({ points }: Shape, { lengths }: Grade): number => lengths * Math.sqrt(Math.max(spanOf(points, 0), spanOf(points, 1)));
/** Whether such a lesson ended with a good walker. */
export const walks = (shape: Shape, grade: Grade): boolean => passes(gradeOf(frameOf(bodyOf(shape)), grade));
/** The body as the room knows it. */
export const bodyOf = ({ points, springs }: Shape): Body => ({ v: 1, id: 'evolved', name: 'Evolved', points, springs });
const flat = groundOf({ kind: 'flat' });
/** A lesson for a body, in the world of every other creature. */
export const lessonFor = (shape: Shape, seed: number): Setup => ({ body: bodyOf(shape), ground: flat, limits: HOME, brain: 'network', method: MAIN, n: BREED.lesson.n, seed });
/** The seed of the lesson that body `at` of a run gets, and of those that a body gets when it is taught again. */
export const seedOf = (run: number, at: number): number => pairKey(run, 1, at);
export const seedAgain = (run: number, at: number, k: number): number => pairKey(run, 2 + k, at);

/** What is kept of a run: the bodies follow from it. A length is kept to a thousandth, and that is all that the run itself goes by. */
export interface Told { seed: number; upright: readonly number[]; lengths: readonly number[]; struck: readonly number[]; tangles?: number }
/** What evolution adds, from the recorded runs against as many bodies that are all random tangles: in how many of the places the evolved body goes further for its size, how many times as far in the middle place, and which share of all bodies learned to walk well. */
export interface Against { places: number; further: number; times: number; good: number; goodRandom: number }
/** The recorded wall: one whole run, and the champion of each body that has a place, in a link that the room can open. */
export interface StoredWall extends Told { v: 1; spec: string; recorded: string; against: Against; places: readonly { at: number; link: string }[] }
/** What the lessons of one body came to when it was taught again. */
export interface Again { at: number; upright: number[]; lengths: number[] }
/** One recorded run: a line of `board/breeds/`. */
export interface BreedRecord extends Told { v: 1; spec: string; again: Again[]; hash: string; node: string; on: string; seconds: number }
export const goodAgain = (shape: Shape, { upright, lengths }: Pick<Again, 'upright' | 'lengths'>): number => upright.filter((up, i) => walks(shape, { upright: up, lengths: lengths[i]! })).length;

export class Breeding {
  readonly seed: number;
  /** How many bodies start as random tangles. If all of them do, nothing evolves, and that is what the recorded runs are held against. */
  readonly tangles: number;
  /** Every body so far, in the order they were made, and what each came to. */
  readonly made: Child[] = []; readonly grades: (Grade | null)[] = [];
  /** The best body of each kind, as far as lessons have ended. */
  readonly places = new Map<string, number>();
  /** The same without the last few lessons, which is what the next body is made from. */
  #parents = new Map<string, number>(); #counted = 0; #told = 0; #struck = new Set<number>();

  constructor(seed: number, tangles: number = BREED.tangles) { this.seed = seed; this.tangles = tangles; }
  /** A run as it was, from its seed and what every lesson came to. It can go on from there. */
  static from({ seed, upright, lengths, struck, tangles }: Told): Breeding { const run = new Breeding(seed, tangles); upright.forEach((up, i) => { run.next(); run.tell(i, { upright: up, lengths: lengths[i]! }); }); struck.forEach((at) => run.strike(at)); return run; }
  /** How many lessons have ended. */
  get told(): number { return this.#told; }
  /** The next body to teach, or null while it has to wait for a lesson that is still going on. */
  next(): Child | null {
    const at = this.made.length, { behind } = BREED;
    for (const ripe = at - behind; this.#counted < ripe; this.#counted++) { if (!this.grades[this.#counted]) return null; this.#keep(this.#parents, this.#counted); }
    const luck = new Luck(pairKey(this.seed, 0, at)), known = [...this.#parents.entries()].sort(([a], [b]) => KINDS.indexOf(a) - KINDS.indexOf(b)), parent = at < this.tangles || !known.length ? null : luck.pick(known)[1], shape = parent === null ? tangle(luck) : changed(this.made[parent]!, luck), child = { ...shape, at, parent, kind: kindOf(shape)! };
    this.made.push(child); this.grades.push(null); return child;
  }
  /** Tells what the lesson of a body came to. The answer is whether it has a place now. */
  tell(at: number, { upright, lengths }: Grade): boolean { this.grades[at] = { upright, lengths: Math.round(1000 * lengths) / 1000 }; this.#told++; return this.#keep(this.places, at); }
  /** Takes a body off the wall for good, because it only had luck. The next best of its kind gets the place. */
  strike(at: number): void {
    const { kind } = this.made[at]!; this.#struck.add(at);
    for (const [places, end] of [[this.places, this.made.length], [this.#parents, this.#counted]] as const) { places.delete(kind); for (let i = 0; i < end; i++) if (this.grades[i] && this.made[i]!.kind === kind) this.#keep(places, i); }
  }
  /** A good walker comes before one that is not. Then the faster one for its size, and between two alike the older one. */
  #keep(places: Map<string, number>, at: number): boolean {
    const { kind } = this.made[at]!, was = places.get(kind); if (this.#struck.has(at) || !this.grades[at]!.lengths || (was !== undefined && !this.beats(at, was))) return false;
    places.set(kind, at); return true;
  }
  beats(a: number, b: number): boolean {
    const [one, two] = [this.grades[a]!, this.grades[b]!], good = Number(walks(this.made[a]!, one)) - Number(walks(this.made[b]!, two)), more = worthOf(this.made[a]!, one) - worthOf(this.made[b]!, two);
    return good ? good > 0 : more ? more > 0 : a < b;
  }
  /** The good walkers among the best. */
  get walking(): number { return [...this.places.values()].filter((at) => walks(this.made[at]!, this.grades[at]!)).length; }
  /** The bodies that this one comes from, from a random tangle to itself. */
  lineOf(at: number): Child[] { const line: Child[] = []; for (let one: number | null = at; one !== null; one = this.made[one]!.parent) line.unshift(this.made[one]!); return line; }
}
