/**
 * The hand-written planner: ordinary code with no learning in it. It teaches the policy, and it is the classical rival
 * on the Board. Its next move depends on the table as it is now and on a few coins that the episode's seed settles, so
 * it needs no memory: it can take over from any table, and its plan of sixteen moves is what it would do on a copy.
 *
 * - It picks what to push, leaning to the nearer thing, and does the other one afterwards.
 * - It walks the fingertip round everything to the far side of the thing.
 * - It pushes the thali through its middle, and corrects by moving round its rim.
 * - It drives the spoon like a car: pushed at its middle it slides, pushed further out it turns.
 */
import { along, curves, type Curve, type Pose } from './curves.ts';
import { angleOf, PI, pointAt, wrap } from './maths.ts';
import type { Actor } from './episode.ts';
import { asWritten } from './demo.ts';
import { coin } from './rng.ts';
import { route, type Block, type Way } from './route.ts';
import { disc, gap, RADIUS, shapeOf, shapesOn, SPOON, spoonAt, wallGap } from './shapes.ts';
import { SPEC } from './spec.ts';
import { move } from './step.ts';
import { distances } from './task.ts';
import { AT, present, snapshot, type World } from './world.ts';

/** The planner's own settings, in table widths. None of them is a rule of the table. */
export const HABITS = {
  /** How far ahead of the fingertip its target runs: while walking, and while pushing each thing. */
  walk: 0.13, thali: 0.15, spoon: 0.06,
  /** How a push slows down near the end: the target's lead for each table width still to go, and the least lead. */
  ease: 2, least: 0.012,
  /** Room to spare round each thing: for the fingertip, then for what is being pushed. */
  room: { finger: 0.016, tumbler: 0.03, thali: 0.03, spoon: 0.02 },
  /** Close enough to leave a thing alone: while still beside it, and once the fingertip has gone. */
  done: { thali: [0.009, 0.017], spoon: [0.018, 0.021] },
  /** The tightest curve a spoon is driven round. */
  curve: 0.06,
  /** How much of a spoon's path ahead settles where it is pushed. */
  look: 0.03,
  /** How hard the fingertip is told to slide along the spoon to its place, how far in it presses, and how it waits while it is out of place. */
  /** What it costs to walk round to the spoon's other side, as a distance. */
  round: 0.25, runs: 0.5,
  /** How near the spoon has to be for short pushes to be weighed, and how closely they have to place it. */
  near: 0.15, fine: 0.012,
  /** What being too close to each thing costs a spoon's way, and the room the fingertip wants behind the thali. */
  fear: { thali: 0.15, tumbler: 0.4, wall: 0.4 }, elbow: 0.008,
  slide: 3, press: 0.004, steady: [1.3, 0.025],
} as const;

const TIP = RADIUS.finger, { room } = HABITS;
const length = (x: number, y: number) => Math.sqrt(x * x + y * y);
const clamp = (v: number, low: number, high: number) => (v < low ? low : v > high ? high : v);
/** What the coins are asked. */
const ASK = { first: 1, thali: 2, spoon: 3, tumbler: 4, side: 5 } as const;

/** The things on the table as blocks for something of this radius that wants to pass. */
function blocks(w: World, radius: number, spare: { tumbler: number; thali: number; spoon: number }, seed: number, but?: 'thali' | 'spoon'): Block[] {
  const list: Block[] = [];
  if (present(w, 'tumbler')) list.push({ x: w[AT.tumbler + 1]!, y: w[AT.tumbler + 2]!, ux: 1, uy: 0, half: 0, reach: RADIUS.tumbler + radius + spare.tumbler, coin: coin(seed, ASK.tumbler) });
  if (but !== 'thali') list.push({ x: w[AT.thali + 1]!, y: w[AT.thali + 2]!, ux: 1, uy: 0, half: 0, reach: RADIUS.thali + radius + spare.thali, coin: coin(seed, ASK.thali) });
  if (but !== 'spoon' && present(w, 'spoon')) list.push({ x: w[AT.spoon + 1]!, y: w[AT.spoon + 2]!, ux: w[AT.spoon + 3]!, uy: w[AT.spoon + 4]!, half: SPOON.half, reach: SPOON.bowl + radius + spare.spoon, coin: coin(seed, ASK.spoon) });
  return list;
}

/** The fingertip's target on its way to a place, round everything. */
function walk(w: World, seed: number, x: number, y: number): { to: [number, number]; far: number } {
  const fx = w[AT.finger]!, fy = w[AT.finger + 1]!, way = route(fx, fy, clamp(x, TIP, 1 - TIP), clamp(y, TIP, 1 - TIP), blocks(w, TIP, { tumbler: room.tumbler, thali: room.finger, spoon: room.finger }, seed), TIP + 0.005);
  const dx = way.x - fx, dy = way.y - fy, d = length(dx, dy) || 1, lead = way.straight ? Math.min(d, HABITS.walk) : HABITS.walk;
  return { to: [fx + (dx / d) * lead, fy + (dy / d) * lead], far: way.far };
}

/** The thali's next direction: straight to its outline, or round whatever is between. */
function thaliWay(w: World, seed: number): Way {
  return route(w[AT.thali + 1]!, w[AT.thali + 2]!, w[AT.thaliGoal]!, w[AT.thaliGoal + 1]!, blocks(w, RADIUS.thali, { tumbler: room.thali, thali: 0, spoon: room.thali / 2 }, seed, 'thali'), RADIUS.thali + 0.01);
}
/** Turns to try when there is no room behind the thali: straight on first, then more and more to one side. */
const SIDEWAYS: readonly (readonly [number, number])[] = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2].map((a) => pointAt(a));
function pushThali(w: World, seed: number): [number, number] {
  const x = w[AT.thali + 1]!, y = w[AT.thali + 2]!, way = thaliWay(w, seed), d = length(way.x - x, way.y - y) || 1, back = RADIUS.thali + TIP, ox = (way.x - x) / d, oy = (way.y - y) / d;
  const others = shapesOn(w, 'thali').filter(([body]) => body !== 'finger').map(([, shape]) => shape);
  let dx = ox, dy = oy;
  for (const [c, s] of SIDEWAYS) {
    dx = ox * c - oy * s; dy = ox * s + oy * c;
    const stand = disc(x - dx * back, y - dy * back, TIP);
    if (wallGap(stand) >= 0 && others.every((o) => gap(stand, o) >= HABITS.elbow)) break;
    dx = ox; dy = oy;
  }
  const fx = w[AT.finger]! - x, fy = w[AT.finger + 1]! - y, far = length(fx, fy), behind = -(fx * dx + fy * dy) / (far || 1);
  // Behind it, or nearly: push. The target is on the line through the middle, so the fingertip slides round the rim to it.
  if (far < back + 0.02 && behind > 0.7) {
    const left = way.straight && dx === ox ? way.far : 0.05, lead = clamp(left * HABITS.ease, HABITS.least, HABITS.thali) * clamp((behind - 0.7) / 0.25, 0.1, 1), side = fx * dy - fy * dx;
    return [x - dx * back + dx * lead - dy * side * 0.6, y - dy * back + dy * lead + dx * side * 0.6];
  }
  return walk(w, seed, x - dx * (back + 0.008), y - dy * (back + 0.008)).to;
}

/** How far out along the spoon a push has to be for it to turn on a circle of radius one. */
const LEVER = (SPEC.spoon.length * SPEC.spoon.length) / 12;
/** Slightly different ways to arrive that all count as in place: turned a little, or a little too far along. */
const ARRIVE: readonly (readonly [turn: number, along: number, run: number])[] = [0.1, 0.06, 0.03, 0].flatMap((run) => ([[0, 0], [0.12, 0], [-0.12, 0], [0, 0.01], [0, -0.01]] as const).map(([t, a]) => [t, a, run] as const));

/** What a spoon at this pose, with the fingertip at that place beside it, would be too close to, as a cost. The tumbler counts most. */
function crowded(w: World, p: Pose, tipX: number, tipY: number): number {
  const [c, s] = pointAt(p.angle), spoon = spoonAt(p.x, p.y, c, s), tip = disc(tipX, tipY, TIP), thali = shapeOf(w, 'thali');
  let cost = 0;
  if (gap(spoon, thali) < 0.004) cost += HABITS.fear.thali;
  if (gap(tip, thali) < 0.002) cost += HABITS.fear.thali * 2;
  if (present(w, 'tumbler')) { const tumbler = shapeOf(w, 'tumbler'), spare = Math.min(gap(spoon, tumbler), gap(tip, tumbler)); if (spare < room.spoon) cost += HABITS.fear.tumbler * (spare < room.spoon / 2 ? 2 : 1); }
  if (wallGap(spoon) < 0.004 || wallGap(tip) < 0) cost += HABITS.fear.wall;
  return cost;
}
/** The same along a whole path. */
function trouble(w: World, side: 1 | -1, from: Pose, curve: Curve, enough: number): number {
  let cost = 0;
  for (let far = 0; ; far += 0.03) {
    const p = along(from, curve, HABITS.curve, Math.min(far, curve.far)), [c, s] = pointAt(p.angle);
    cost += crowded(w, { x: p.x, y: p.y, angle: p.angle - (side * PI) / 2 }, p.x - c * (SPOON.thick + TIP), p.y - s * (SPOON.thick + TIP));
    if (far >= curve.far || cost > enough) return cost;
  }
}
/** Where along the spoon the push for a bend belongs, measured to the bowl. */
const pushAt = (side: 1 | -1, bend: number) => (side * bend * LEVER) / HABITS.curve;

/** A short push: from one side at a set distance out from the middle, or on one end along the handle. */
interface Stroke { end: boolean; side: 1 | -1; at: number; far: number }
const FARS = [0.008, 0.016, 0.028, 0.045, 0.07], OUTS = [-0.055, -0.03, 0, 0.03, 0.055];
const STROKES: readonly Stroke[] = ([1, -1] as const).flatMap((side) => FARS.flatMap((far) => [...OUTS.map((at) => ({ end: false, side, at, far })), { end: true, side, at: 0, far }]));

/** Where a short push leaves a spoon. */
function after(p: Pose, k: Stroke): Pose {
  if (k.end) { const [c, s] = pointAt(p.angle); return { x: p.x + k.side * c * k.far, y: p.y + k.side * s * k.far, angle: p.angle }; }
  const q = (k.side * PI) / 2, to = along({ x: p.x, y: p.y, angle: p.angle + q }, bendOf(k), HABITS.curve, k.far);
  return { x: to.x, y: to.y, angle: to.angle - q };
}
const bendOf = (k: Stroke): Curve => ({ bends: [(k.side * k.at * HABITS.curve) / LEVER, 0, 0], lengths: [k.far, 0, 0], far: k.far });
/** The further of a spoon's two ends from where it belongs. */
function missed(p: Pose, gx: number, gy: number, gc: number, gs: number): number {
  const [c, s] = pointAt(p.angle), dx = p.x - gx, dy = p.y - gy, ex = SPOON.end * (c - gc), ey = SPOON.end * (s - gs);
  return Math.max(length(dx + ex, dy + ey), length(dx - ex, dy - ey));
}
/** Where the fingertip stands for a push: beside the spoon, or at one end of it. */
function standFor(p: Pose, k: Stroke, spare: number): [number, number] {
  const [c, s] = pointAt(p.angle), back = (k.end ? SPOON.end : SPOON.thick) + TIP + spare;
  return k.end ? [p.x - k.side * c * back, p.y - k.side * s * back] : [p.x + k.at * c + k.side * s * back, p.y + k.at * s - k.side * c * back];
}

export interface Drive { end: boolean; side: 1 | -1; curve: Curve; from: Pose; at: number; cost: number }

export function driveFor(w: World, seed: number): Drive {
  const x = w[AT.spoon + 1]!, y = w[AT.spoon + 2]!, axis = angleOf(w[AT.spoon + 3]!, w[AT.spoon + 4]!), goalAxis = angleOf(w[AT.spoonGoal + 2]!, w[AT.spoonGoal + 3]!), gx = w[AT.spoonGoal]!, gy = w[AT.spoonGoal + 1]!, gc = w[AT.spoonGoal + 2]!, gs = w[AT.spoonGoal + 3]!, fx = w[AT.finger]!, fy = w[AT.finger + 1]!;
  let best: Drive | null = null;
  const lean = 0.08 * (2 * coin(seed, ASK.side) - 1), ux = w[AT.spoon + 3]!, uy = w[AT.spoon + 4]!, out = (fx - x) * ux + (fy - y) * uy, off = (fy - y) * ux - (fx - x) * uy;
  /** What it costs the fingertip to get to where a push starts. */
  const reach = (k: Stroke) => { const [px, py] = standFor({ x, y, angle: axis }, k, 0), there = k.end ? out * k.side < -SPOON.end + 0.01 : off * k.side < 0; return length(px - fx, py - fy) + (there ? 0 : HABITS.round); };
  for (const side of [1, -1] as const) {
    // Its heading is a quarter turn from its bowl, to the side it is pushed toward.
    const from = { x, y, angle: wrap(axis + (side * PI) / 2) };
    for (const [turned, over, run] of ARRIVE) {
      const facing = wrap(goalAxis + turned + (side * PI) / 2), [hc, hs] = pointAt(facing), goal = { x: gx + over * gc - hc * run, y: gy + over * gs - hs * run, angle: facing };
      for (const bare of curves(from, goal, HABITS.curve)) {
        const curve = { ...bare, far: bare.far + run }, most = 2.2 * curve.far + side * lean + (turned || over ? 0.01 : 0) + HABITS.runs * (0.1 - run);
        if (best && most >= best.cost) continue;
        const at = pushFor(side, curve, from), cost = most + reach({ end: false, side, at, far: 0 });
        if (best && cost >= best.cost) continue;
        const all: number = cost + trouble(w, side, from, curve, best ? best.cost - cost : Infinity);
        if (!best || all < best.cost) best = { end: false, side, curve, from, at, cost: all };
      }
    }
  }
  // When something is between the spoon and its outline, it may first be driven to a corner on the way round.
  const way = route(x, y, gx, gy, blocks(w, SPOON.end, { tumbler: room.spoon, thali: 0.01, spoon: 0 }, seed, 'spoon'), SPOON.end);
  if (!way.straight) for (const side of [1, -1] as const) for (const [tx, ty] of [[way.x - x, way.y - y], [gx - x, gy - y], [gx - way.x, gy - way.y]] as const) {
    const from = { x, y, angle: wrap(axis + (side * PI) / 2) }, goal = { x: way.x, y: way.y, angle: angleOf(tx, ty) }, rest = 2.2 * Math.max(0, way.far - length(way.x - x, way.y - y)) + 0.3;
    for (const curve of curves(from, goal, HABITS.curve)) {
      const at = pushFor(side, curve, from), cost = 2.2 * curve.far + side * lean + rest + reach({ end: false, side, at, far: 0 });
      if (cost < best!.cost) { const all = cost + trouble(w, side, from, curve, best!.cost - cost); if (all < best!.cost) best = { end: false, side, curve, from, at, cost: all }; }
    }
  }
  const now = { x, y, angle: axis };
  // Nearly there, one or two short pushes may do what a car could only do by driving round once more.
  if (missed(now, gx, gy, gc, gs) < HABITS.near) for (const first of STROKES) {
    const then = after(now, first), begin = reach(first) + 2.2 * first.far + (first.end ? 0.05 : first.side * lean) + crowded(w, now, ...standFor(now, first, 0)) + crowded(w, then, ...standFor(then, first, 0));
    const consider = (cost: number) => { if (cost < best!.cost) best = first.end ? { end: true, side: first.side, curve: { bends: [0, 0, 0], lengths: [first.far, 0, 0], far: first.far }, from: now, at: 0, cost } : { end: false, side: first.side, curve: bendOf(first), from: { x, y, angle: wrap(axis + (first.side * PI) / 2) }, at: first.at, cost }; };
    if (begin >= best!.cost) continue;
    consider(begin + 15 * Math.max(0, missed(then, gx, gy, gc, gs) - HABITS.fine));
    for (const second of STROKES) {
      const cost = begin + (second.end === first.end && second.side === first.side ? 0.03 + Math.abs(second.at - first.at) : HABITS.round + 0.1) + 2.2 * second.far;
      if (cost >= best!.cost) continue;
      const last = after(then, second), miss = cost + 15 * Math.max(0, missed(last, gx, gy, gc, gs) - HABITS.fine);
      if (miss < best!.cost) consider(miss + crowded(w, then, ...standFor(then, second, 0)) + crowded(w, last, ...standFor(last, second, 0)));
    }
  }
  return best!;
}

/** How far out to push for the next stretch of a path. A short bend in it counts for little, so the fingertip does not jump about. */
function pushFor(side: 1 | -1, curve: Curve, from: Pose): number {
  const soon = along(from, curve, HABITS.curve, HABITS.look), bend = (wrap(soon.angle - from.angle) / Math.min(HABITS.look, Math.max(curve.far, 0.01))) * HABITS.curve;
  return clamp(pushAt(side, bend), -0.06, 0.058);
}

function pushSpoon(w: World, seed: number): [number, number] {
  const { end, side, curve, from, at: want } = driveFor(w, seed), ux = w[AT.spoon + 3]!, uy = w[AT.spoon + 4]!, x = w[AT.spoon + 1]!, y = w[AT.spoon + 2]!, fx = w[AT.finger]! - x, fy = w[AT.finger + 1]! - y, out = fx * ux + fy * uy, off = fy * ux - fx * uy;
  const far = clamp(curve.far * HABITS.ease, HABITS.least, HABITS.spoon);
  if (end) {
    // Along the handle: the fingertip stays on its line, as it stays behind the thali.
    if (out * side < -SPOON.end && out * side > -SPOON.end - TIP - 0.02 && Math.abs(off) < 0.015) { const reach = side * (far - SPOON.end - TIP), back = -off * 1.5; return [x + ux * reach - uy * back, y + uy * reach + ux * back]; }
  } else if (off * side < 0 && Math.abs(off) < SPOON.thick + TIP + 0.03 && Math.abs(out) < SPOON.end) {
    const back = SPOON.thick + TIP, wrong = want - out, go = far * clamp(HABITS.steady[0] - Math.abs(wrong) / HABITS.steady[1], 0, 1);
    // The target is where the fingertip will be when the spoon has gone a little further, so that it leads the turn and
    // does not trail behind it. To slide along the spoon it has to pull harder than the two rub.
    const next = along(from, curve, HABITS.curve, Math.min(go, curve.far)), [nc, ns] = pointAt(next.angle), press = back - Math.max(0, go - curve.far) - HABITS.press, lean = want + HABITS.slide * wrong + SPEC.rub * (go + HABITS.press) * clamp(wrong / 0.008, -1, 1);
    return [next.x + side * ns * lean - nc * press, next.y - side * nc * lean - ns * press];
  }
  return walk(w, seed, ...standFor({ x, y, angle: angleOf(ux, uy) }, { end, side, at: want, far: 0 }, 0.012)).to;
}

/** Whether a thing may be left alone: closely in place, or fairly closely once the fingertip has gone. */
function settled(w: World, body: 'thali' | 'spoon', off: number): boolean {
  const [close, fair] = HABITS.done[body];
  return off <= close || (off <= fair && gap(shapeOf(w, 'finger'), shapeOf(w, body)) > 0.015);
}

function choose(w: World, seed: number): [number, number] {
  const far = distances(w), thali = !settled(w, 'thali', far.thali), spoon = present(w, 'spoon') && !settled(w, 'spoon', Math.max(far.bowlEnd, far.tailEnd));
  if (!thali && !spoon) return [w[AT.finger]!, w[AT.finger + 1]!];
  if (!spoon) return pushThali(w, seed);
  if (!thali) return pushSpoon(w, seed);
  // Something that lies on the other's outline goes first. Otherwise a coin leans to the nearer one.
  const goal = disc(w[AT.thaliGoal]!, w[AT.thaliGoal + 1]!, RADIUS.thali), rest = spoonAt(w[AT.spoonGoal]!, w[AT.spoonGoal + 1]!, w[AT.spoonGoal + 2]!, w[AT.spoonGoal + 3]!);
  if (gap(shapeOf(w, 'spoon'), goal) < 0) return pushSpoon(w, seed);
  if (gap(shapeOf(w, 'thali'), rest) < 0) return pushThali(w, seed);
  const finger = shapeOf(w, 'finger'), toThali = gap(finger, shapeOf(w, 'thali')) + 0.01, toSpoon = gap(finger, shapeOf(w, 'spoon')) + 0.01, a = toSpoon * toSpoon, b = toThali * toThali;
  return coin(seed, ASK.first) < a / (a + b) ? pushThali(w, seed) : pushSpoon(w, seed);
}

/** The planner's next move: where to tell the fingertip to go. */
export function nextMove(w: World, seed: number): [number, number] {
  const [x, y] = choose(w, seed);
  return [asWritten(x), asWritten(y)];
}

/** The planner as one of the four methods. Its plan is what it would do next on a copy of the table. */
export const planner: Actor = {
  method: 'planner',
  plan(_before, now, key) {
    const copy = snapshot(now), moves = new Float64Array(2 * SPEC.policy.plans);
    for (let i = 0; i < SPEC.policy.plans; i++) { const to = nextMove(copy, key.seed); moves.set(to, 2 * i); move(copy, ...to); }
    return { moves };
  },
};
