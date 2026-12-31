/**
 * All the problems of the room on one kind of table: four small lessons, three big tables and six puzzles. The four small lessons are laid out by the small table's own
 * rules, and then become a `Table` like the rest. The physics gives the same bits either way, so everything that was
 * recorded on the small table holds here too. This file also has what a hand may do, and how an episode ends.
 */
import { start } from '../layout.ts';
import { fingerprint } from '../rng.ts';
import { has, LESSONS, SPEC, type Lesson } from '../spec.ts';
import { asPart, PARTS, placement } from '../task.ts';
import { AT, blank, fingerprintOf, SIZE, type World } from '../world.ts';
import { drawFeast } from './layout.ts';
import { drawPuzzle, PUZZLES, type PuzzleName } from './puzzles.ts';
import { edgeGap, gap, others, shape, thing, wallGap, type Placed } from './shapes.ts';
import { FEAST, KINDS } from './spec.ts';
import { inPlace, settled, succeeded, tipped } from './task.ts';
import { HEAD, here, kindOf, lay, outlineAt, PART, thingAt, type Table } from './world.ts';

/** The big tables: how many people sit there, and how long the table's side is. */
export const FEASTS = { E: { people: 2, side: 1.6 }, F: { people: 4, side: 2 }, G: { people: 8, side: 2.8 } } as const;
export type Feast = keyof typeof FEASTS;
/** The puzzles, by the letter that a link knows them by. */
export const RIDDLES = { H: 'gate', I: 'swap', J: 'glass', K: 'shelf', L: 'maze', M: 'drawer' } as const satisfies Record<string, PuzzleName>;
export type Riddle = keyof typeof RIDDLES;
export type Problem = Lesson | Feast | Riddle;
export const FEAST_NAMES = Object.keys(FEASTS) as Feast[], RIDDLE_NAMES = Object.keys(RIDDLES) as Riddle[], PROBLEMS: readonly Problem[] = [...LESSONS, ...FEAST_NAMES, ...RIDDLE_NAMES];
export const isFeast = (p: Problem): p is Feast => p in FEASTS, isRiddle = (p: Problem): p is Riddle => p in RIDDLES;
/** Everything but the four small lessons. */
export const isBig = (p: Problem): p is Feast | Riddle => isFeast(p) || isRiddle(p);
/** The most moves for each outline of a big table, and of a puzzle, where the ways are longer: about twice what the planner takes. */
const MOVES = 200, TWISTS = 300;

/** The table that a problem's layout number stands for. Behind everything that belongs there is a tumbler that does not, off the table until somebody puts it in the way. */
export function startOf(problem: Problem, layout: number): Table {
  const seed = Math.imul(layout, 16) + PROBLEMS.indexOf(problem);
  return isFeast(problem) ? withSpare(drawFeast(FEASTS[problem], seed)) : isRiddle(problem) ? withSpare(drawPuzzle(RIDDLES[problem], seed)) : tableOf(start(problem, layout));
}
export function withSpare(drawn: Table): Table {
  const things = drawn[HEAD.things]!, outlines = drawn[HEAD.outlines]!, cut = thingAt(things), w = new Float64Array(drawn.length + PART.size);
  w.set(drawn.subarray(0, cut)); w.set(drawn.subarray(cut), cut + PART.size); w[cut] = -KINDS.indexOf('tumbler') - 1; w[HEAD.things] = things + 1; w[HEAD.limit] = (w[HEAD.walls] ? TWISTS : MOVES) * outlines;
  return w;
}
export const limitOf = (w: Table): number => Math.abs(w[HEAD.limit]!);
/** How long the side of a problem's table is. */
export const sideOf = (problem: Problem): number => (isFeast(problem) ? FEASTS[problem].side : isRiddle(problem) ? PUZZLES[RIDDLES[problem]](() => 0.5).side : 1);
/** Which thing is the tumbler that a visitor may put in the way: the last one. */
export const spareOf = (w: Table): number => w[HEAD.things]! - 1;

const SLOTS = ['thali', 'spoon', 'tumbler'] as const, FARS = { thali: AT.thaliFar, spoon: AT.spoonFar } as const;
/** The small table as a big one of side 1. Its things are always the thali, the spoon and the tumbler, and the ones that a lesson leaves out are off the table. */
export function tableOf(o: World): Table {
  const spoon = o[AT.spoon] === 1, w = lay({ side: 1, limit: -SPEC.time.moves, finger: [0, 0], things: SLOTS.map((kind) => ({ kind, x: 0, y: 0 })), outlines: [{ kind: 'thali', x: o[AT.thaliGoal]!, y: o[AT.thaliGoal + 1]! }, ...(spoon ? [{ kind: 'spoon', x: o[AT.spoonGoal]!, y: o[AT.spoonGoal + 1]!, cos: o[AT.spoonGoal + 2]!, sin: o[AT.spoonGoal + 3]! } as const] : [])] });
  w.set(o.subarray(0, AT.thali)); w[HEAD.push] = o[AT.push]!;
  SLOTS.forEach((body, i) => { const at = thingAt(i); w.set(o.subarray(AT[body] + 1, AT[body] + 8), at + 1); if (o[AT[body]] !== 1) w[at] = -w[at]!; if (body === 'tumbler') w[at + PART.tipped] = o[AT.tipped]!; });
  w[outlineAt(w, 0) + 5] = o[FARS.thali]!; if (spoon) w[outlineAt(w, 1) + 5] = o[FARS.spoon]!;
  // The spoon's outline is kept for the fingerprint in a lesson without a spoon too.
  return w;
}
export const isSmall = (w: Table): boolean => w[HEAD.limit]! < 0;
/** And back, for whatever was taught or recorded on the small table. */
export function smallOf(w: Table, rest: readonly number[] = NOWHERE): World {
  const o = blank(), j = outlineAt(w, 0), spoon = w[HEAD.outlines]! > 1;
  o.set(w.subarray(0, AT.thali)); o[AT.push] = w[HEAD.push]!;
  SLOTS.forEach((body, i) => { const at = thingAt(i); o[AT[body]] = w[at]! > 0 ? 1 : 0; o.set(w.subarray(at + 1, at + 8), AT[body] + 1); });
  o[AT.tipped] = w[thingAt(2) + PART.tipped]!;
  o[AT.thaliGoal] = w[j + 1]!; o[AT.thaliGoal + 1] = w[j + 2]!; o[AT.thaliFar] = w[j + 5]!;
  if (spoon) { const k = outlineAt(w, 1); for (let i = 0; i < 4; i++) o[AT.spoonGoal + i] = w[k + 1 + i]!; o[AT.spoonFar] = w[k + 5]!; } else rest.forEach((v, i) => { o[AT.spoonGoal + i] = v; });
  return o;
}
const NOWHERE: readonly number[] = [0, 0, 0, 0];
if (SIZE !== 42) throw new Error('The small table has changed, and this file has not.');

export const over = (w: Table, move: number): boolean => (isSmall(w) ? succeeded(w) || w[thingAt(2) + PART.tipped] === 1 : settled(w)) || move >= limitOf(w);
export interface Outcome { success: boolean; /** How many tumblers lie on their side. */ tipped: number; moves: number; /** The share of the outlines that are filled. On the small table, how much of the way has been covered. */ placement: number; done: number; of: number; fingerprint: string }
export function outcomeOf(w: Table, moves: number, problem: Problem, layout: number): Outcome {
  const done = inPlace(w), of = w[HEAD.outlines]!;
  if (!isSmall(w)) return { success: succeeded(w), tipped: tipped(w), moves, placement: done / of, done, of, fingerprint: fingerprint(w) };
  // A lesson without a spoon still holds the place of its outline, which no rule reads and every fingerprint does.
  const small = smallOf(w, has(problem as Lesson, 'spoon') ? NOWHERE : Array.from(start(problem as Lesson, layout).subarray(AT.spoonGoal, AT.spoonGoal + 4)));
  return { success: succeeded(w), tipped: tipped(w), moves, placement: placement(small), done, of, fingerprint: fingerprintOf(small) };
}

/** Something that a visitor did before a move: a thing, by its number, and where it lies now. The numbers are the ones that a link can hold. */
export interface Change { move: number; thing: number; present: boolean; x: number; y: number; cos: number; sin: number }
export const toLink = (v: number, side: number): number => (asPart(v / side) / PARTS) * side;
const turnToLink = (v: number): number => (asPart((v + 1) / 2) / PARTS) * 2 - 1, length = (x: number, y: number) => Math.sqrt(x * x + y * y);
/** Sixteen directions, a sixteenth of a turn apart, made with square roots alone. */
const AROUND: readonly (readonly [number, number])[] = (() => {
  const half = Math.SQRT1_2, c = Math.sqrt((1 + half) / 2), s = Math.sqrt((1 - half) / 2), first = [[1, 0], [c, s], [half, half], [s, c]] as const;
  return [0, 1, 2, 3].flatMap((quarter) => first.map(([x, y]) => (quarter === 0 ? [x, y] : quarter === 1 ? [-y, x] : quarter === 2 ? [-x, -y] : [y, -x]) as [number, number]));
})();
/** The least room between a thing that is put down and whatever is there already. */
const ROOM = 0.001;
/** The nearest place to a wanted one where a thing touches nothing: the wanted one, then rings around it a hundredth apart. */
export function freePlace(w: Table, i: number, wanted: Placed): [number, number] | null {
  const side = w[HEAD.side]!, rest = [shape0(w), ...others(w, i)], fits = (x: number, y: number) => { const s = { ...wanted, x: toLink(x, side), y: toLink(y, side) }; return edgeGap(side, s) >= ROOM && rest.every((o) => gap(s, o) >= ROOM) && wallGap(w, s) >= ROOM; };
  if (fits(wanted.x, wanted.y)) return [wanted.x, wanted.y];
  for (let ring = 1; ring <= 140 * side; ring++) for (const [dx, dy] of AROUND) {
    const x = wanted.x + 0.01 * ring * dx, y = wanted.y + 0.01 * ring * dy;
    if (x > 0 && x < side && y > 0 && y < side && fits(x, y)) return [x, y];
  }
  return null;
}
const shape0 = (w: Table): Placed => ({ shape: 'disc', r: SPEC.finger.radius, x: w[HEAD.finger]!, y: w[HEAD.finger + 1]!, cos: 1, sin: 0 });

/** What a hand asked for, as the change that the table will take: rounded as a link rounds it, and out of everything's way. Null when there is no room at all. */
export function settle(w: Table, move: number, i: number, x: number, y: number, cos = 1, sin = 0): Change | null {
  const side = w[HEAD.side]!, size = length(cos, sin), c = turnToLink(size > 0 ? cos / size : 1), s = turnToLink(size > 0 ? sin / size : 0), n = length(c, s), place = freePlace(w, i, shape(kindOf(w, i), x, y, c / n, s / n));
  return place && { move, thing: i, present: true, x: toLink(place[0], side), y: toLink(place[1], side), cos: c, sin: s };
}
export const takeAway = (move: number, i: number): Change => ({ move, thing: i, present: false, x: 0, y: 0, cos: 1, sin: 0 });
/** Puts a change on the table. False when it cannot be there, which only a link from somebody else can ask for: it is then moved to the nearest free place. A tumbler that lay on its side stands again. */
export function apply(w: Table, change: Change): boolean {
  const at = thingAt(change.thing), kind = Math.abs(w[at]!), spoon = kindOf(w, change.thing) === 'spoon', side = w[HEAD.side]!;
  if (!change.present) { w.fill(0, at, at + PART.size); w[at] = -kind; return true; }
  const n = length(change.cos, change.sin) || 1, c = change.cos / n, s = change.sin / n, place = freePlace(w, change.thing, shape(kindOf(w, change.thing), change.x, change.y, c, s));
  if (!place) return false;
  w.set([kind, toLink(place[0], side), toLink(place[1], side), spoon ? c : 1, spoon ? s : 0, 0, 0, 0, 0], at); w[HEAD.held] = 0;
  return place[0] === change.x && place[1] === change.y;
}
export { FEAST, here, thing };
