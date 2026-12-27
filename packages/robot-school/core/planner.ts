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
  walk: 0.13, thali: 0.06, spoon: 0.02,
  /** The furthest that a target is ever ahead. The fingertip is at its full speed well before that. */
  lead: 0.13,
  /** How a push slows down near the end: the target's lead for each table width still to go, and the least lead. */
  ease: 2, least: 0.012,
  /** Room to spare round each thing: for the fingertip, then for what is being pushed. */
  room: { finger: 0.016, tumbler: 0.05, thali: 0.045, spoon: 0.02 },
  /** Close enough to leave a thing alone: while still beside it, and once the fingertip has gone. */
  done: { thali: [0.009, 0.017], spoon: [0.018, 0.021] },
  /** The tightest curve a spoon is driven round, and how the ride is steered: how soon it swings wide to arrive facing right, how keenly, and how near it stops getting keener. */
  curve: 0.055, ride: { turn: 1, keen: 2.5, near: 0.06, most: 1.2, square: 0.4 },
  /** Where the last stretch begins, and how square and how level the spoon has to be before it is nudged along. */
  last: { near: 0.2, close: 0.05, square: 0.12, level: 0.008 },
  /** What it costs to walk round to the spoon's other side, as a distance. And how near the fingertip is when it counts as beside the spoon. */
  round: 0.8, beside: 0.02,
  /** What being too close to each thing costs a spoon's way, and the room the fingertip wants behind the thali. */
  fear: { thali: 0.15, tumbler: 0.4, wall: 0.4 }, elbow: 0.008,
  /** How far out of place the fingertip may be and still slide along the spoon, how hard it slides, and how hard it presses. */
  slip: 0.04, slide: 2.2, press: 0.004,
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

interface Pose { x: number; y: number; angle: number }
/** How far out along the spoon a push has to be for it to turn on a circle of radius one. */
const LEVER = (SPEC.spoon.length * SPEC.spoon.length) / 12;
const FAR_OUT = LEVER / HABITS.curve, QUARTER = PI / 2;

/**
 * How sharply to bend, for each table width of the way, so as to arrive at a place facing a set way. It is Park and
 * Kuipers' control law for a smooth ride (2011): near and far it changes a little at a time, so what it does next is
 * never a surprise.
 */
function bendTo(from: Pose, to: Pose): number {
  const dx = to.x - from.x, dy = to.y - from.y, sight = angleOf(dx, dy), toFace = wrap(to.angle - sight), faces = wrap(from.angle - sight), { turn, keen } = HABITS.ride;
  const bend = -(keen * (faces - angleOf(1, -turn * toFace)) + (1 + turn / (1 + turn * turn * toFace * toFace)) * pointAt(faces)[1]) / Math.max(length(dx, dy), HABITS.ride.near);
  return clamp(bend, -1 / HABITS.curve, 1 / HABITS.curve);
}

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
/** Rides to a place on paper, and says what it costs: how long the way is and what it comes too close to. And whether it arrives facing right, and whether the way is free. */
function ride(w: World, side: 1 | -1, from: Pose, to: Pose): { cost: number; free: boolean; good: boolean } {
  const pace = 0.03; let { x, y, angle } = from, cost = 0, free = true;
  for (let far = 0; far < HABITS.ride.most; far += pace) {
    const [c, s] = pointAt(angle), left = length(to.x - x, to.y - y), wrong = Math.abs(wrap(to.angle - angle)), crowd = crowded(w, { x, y, angle: angle - side * QUARTER }, x - c * (SPOON.thick + TIP), y - s * (SPOON.thick + TIP));
    cost += 2.2 * pace + crowd; if (crowd > 0) free = false;
    if (left < pace) return { cost: cost + wrong * 0.2, free, good: wrong < HABITS.ride.square };
    const mid = angle + (bendTo({ x, y, angle }, to) * pace) / 2, [mc, ms] = pointAt(mid);
    x += mc * pace; y += ms * pace; angle = 2 * mid - angle;
  }
  return { cost: cost + 1, free: false, good: false };
}

/** A push on the spoon: toward one side, this far out from its middle toward the bowl, and how far there is still to go. Or on one end, along the handle. */
export interface Push { end: boolean; side: 1 | -1; at: number; bend: number; far: number }
/** Where the fingertip stands for a push: beside the spoon, or at one end of it. */
function standFor(p: Pose, k: Pick<Push, 'end' | 'side' | 'at'>, spare: number): [number, number] {
  const [c, s] = pointAt(p.angle), back = (k.end ? SPOON.end : SPOON.thick) + TIP + spare;
  return k.end ? [p.x - k.side * c * back, p.y - k.side * s * back] : [p.x + k.at * c + k.side * s * back, p.y + k.at * s - k.side * c * back];
}

export function pushFor(w: World, seed: number): Push {
  const x = w[AT.spoon + 1]!, y = w[AT.spoon + 2]!, ux = w[AT.spoon + 3]!, uy = w[AT.spoon + 4]!, axis = angleOf(ux, uy), gx = w[AT.spoonGoal]!, gy = w[AT.spoonGoal + 1]!, goalAxis = angleOf(w[AT.spoonGoal + 2]!, w[AT.spoonGoal + 3]!), now = { x, y, angle: axis };
  const fx = w[AT.finger]!, fy = w[AT.finger + 1]!, out = (fx - x) * ux + (fy - y) * uy, off = (fy - y) * ux - (fx - x) * uy, here: 1 | -1 = off < 0 ? 1 : -1;
  // What is left, as the spoon sees it: along itself, to its side, and to turn.
  const along = (gx - x) * ux + (gy - y) * uy, across = (gy - y) * ux - (gx - x) * uy, turn = wrap(goalAxis - axis), { close, square, level } = HABITS.last;
  /** The last stretch, one thing at a time: turn it, slide it sideways, then nudge it along by its end. */
  const settle = (): Push => {
    if (Math.abs(turn) > square) { const side = Math.abs(across) > 0.006 ? (across > 0 ? 1 : -1) : here; return { end: false, side, at: side * (turn > 0 ? 1 : -1) * FAR_OUT, bend: (turn > 0 ? 1 : -1) / HABITS.curve, far: Math.abs(turn) * HABITS.curve }; }
    if (Math.abs(across) > level) { const side = across > 0 ? 1 : -1, bend = clamp(turn / 0.04, -0.5 / HABITS.curve, 0.5 / HABITS.curve); return { end: false, side, at: side * bend * LEVER, bend, far: Math.abs(across) }; }
    return { end: true, side: along > 0 ? 1 : -1, at: 0, bend: 0, far: Math.abs(along) };
  };
  if (length(along, across) < close && Math.abs(turn) < 0.6) return settle();
  // Until then it is driven, from whichever side costs less. A waypoint comes first when something is in between.
  // The coins are for the walk to the spoon. Once the fingertip is beside it, only the table decides, so that every table has one right push.
  const beside = gap(shapeOf(w, 'finger'), shapeOf(w, 'spoon')) < HABITS.beside, others = blocks(w, SPOON.end, { tumbler: room.spoon, thali: 0.01, spoon: 0 }, seed, 'spoon').map((b) => (beside ? { ...b, coin: 0.5 } : b));
  const way = route(x, y, gx, gy, others, SPOON.end), lean = beside ? 0 : 0.08 * (2 * coin(seed, ASK.side) - 1);
  let best: Push | null = null, least = Infinity, arrives = false;
  for (const side of [1, -1] as const) {
    const from = { x, y, angle: wrap(axis + side * QUARTER) }, [px, py] = standFor(now, { end: false, side, at: 0 }, 0), reach = length(px - fx, py - fy) + (side === here && Math.abs(out) < SPOON.end ? 0 : HABITS.round) + side * lean;
    const take = (to: Pose, more: number, cost: number) => { if (reach + more + cost < least) { const bend = bendTo(from, to); least = reach + more + cost; best = { end: false, side, at: side * bend * LEVER, bend, far: length(to.x - x, to.y - y) + more }; } };
    const goal = { x: gx, y: gy, angle: wrap(goalAxis + side * QUARTER) }, straight = ride(w, side, from, goal);
    take(goal, 0, straight.cost); arrives ||= straight.good;
    if (straight.free || way.straight) continue;
    const corner = { x: way.x, y: way.y, angle: angleOf(gx - way.x, gy - way.y) };
    take(corner, 2.2 * Math.max(0, way.far - length(way.x - x, way.y - y)) + 0.1, ride(w, side, from, corner).cost);
  }
  // Too near to swing round and arrive facing right: it is turned where it lies.
  return !arrives && length(along, across) < HABITS.last.near ? settle() : best!;
}

function pushSpoon(w: World, seed: number): [number, number] {
  const { end, side, at, bend, far } = pushFor(w, seed), ux = w[AT.spoon + 3]!, uy = w[AT.spoon + 4]!, x = w[AT.spoon + 1]!, y = w[AT.spoon + 2]!, fx = w[AT.finger]! - x, fy = w[AT.finger + 1]! - y, out = fx * ux + fy * uy, off = fy * ux - fx * uy, axis = angleOf(ux, uy);
  const go = clamp(far * HABITS.ease, HABITS.least, HABITS.spoon);
  if (end) {
    // Along the handle: the fingertip stays on its line, as it stays behind the thali.
    if (out * side < -SPOON.end && out * side > -SPOON.end - TIP - 0.02 && Math.abs(off) < 0.015) { const reach = side * (go - SPOON.end - TIP), back = -off * 1.5; return [x + ux * reach - uy * back, y + uy * reach + ux * back]; }
  } else if (off * side < 0 && Math.abs(off) < SPOON.thick + TIP + 0.03 && Math.abs(at - out) < HABITS.slip && Math.abs(out) < SPOON.end) {
    // The target is where the fingertip will be when the spoon has gone a little further, so that it leads the turn and
    // does not trail behind it. While it is out of place it presses less and slides along to where it belongs.
    const wrong = at - out, press = go * clamp(1.2 - Math.abs(wrong) / HABITS.slip, 0.15, 1), mid = axis + side * QUARTER + (bend * press) / 2, [mc, ms] = pointAt(mid), [nc, ns] = pointAt(axis + side * QUARTER + bend * press);
    const lean = at + HABITS.slide * wrong, back = SPOON.thick + TIP - HABITS.press;
    return [x + mc * press + side * ns * lean - nc * back, y + ms * press - side * nc * lean - ns * back];
  }
  return walk(w, seed, ...standFor({ x, y, angle: axis }, { end, side, at }, 0.012)).to;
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
  const [x, y] = choose(w, seed), fx = w[AT.finger]!, fy = w[AT.finger + 1]!, far = length(x - fx, y - fy), share = far > HABITS.lead ? HABITS.lead / far : 1;
  return [asWritten(fx + (x - fx) * share), asWritten(fy + (y - fy) * share)];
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
