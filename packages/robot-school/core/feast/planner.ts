/**
 * The hand-written planner for a big table. It pushes a thing as the small table's planner does (`core/planner.ts`), and
 * it has to settle one more question: which thing comes next. It takes the one that is the shortest walk away, among
 * those whose outline is free. When something lies on the outline of everything that is left, it first pushes that aside.
 *
 * It keeps no memory. What it does depends on the table as it is and on a few coins that the episode's seed settles, so
 * it can take over from any table.
 */
import type { Plan, PlanKey } from '../episode.ts';
import { angleOf, PI, pointAt, wrap } from '../maths.ts';
import { HABITS as SMALL } from '../planner.ts';
import { coin, pcg } from '../rng.ts';
import { awayFrom, awayFromStep, routeAmong, type Block, type Way } from '../route.ts';
import { SPEC } from '../spec.ts';
import { blocksOn, order, PUSH_BY } from './order.ts';
import { disc, edgeGap, fingertip, gap, reachOf, shape, SPOON, spoonAt, thing, TIP, wallGap, type Placed } from './shapes.ts';
import { FEAST, KINDS, type Kind } from './spec.ts';
import { move } from './step.ts';
import { farFrom } from './task.ts';
import { HEAD, here, kindOf, outlineAt, PART, snapshot, thingAt, type Table } from './world.ts';

export const HABITS = {
  ...SMALL, room: { ...SMALL.room, spoon: 0.03 },
  /** How far ahead of the fingertip its target runs while it pushes a disc. A tumbler is pushed so slowly that it does not tip. */
  push: { thali: 0.06, katori: 0.05, tumbler: 0.018 },
  /** Near a tumbler it goes as one does near glass: its target is never further than this past the place where the two would touch. */
  glass: 0.008,
  /** The room that the fingertip leaves to each kind of thing as it walks by, and that a thing leaves to the others as it is pushed by. */
  walkBy: { thali: 0.016, katori: 0.016, spoon: 0.016, tumbler: 0.05 }, pushBy: PUSH_BY,
  /** Close enough to leave a thing alone: while still beside it, and once the fingertip has gone. */
  enough: { thali: [0.009, 0.017], katori: [0.009, 0.017], tumbler: [0.01, 0.017], spoon: [0.018, 0.021] },
  /** How near the fingertip goes straight to its place, and the room it leaves to everything then. */
  near: 0.12, touch: { thali: 0.004, katori: 0.004, spoon: 0.004, tumbler: 0.016 },
  /** For how many steps the coins hold. */
  toss: 4000,
  /** From how far away a spoon begins to swing round, so as to arrive facing right. */
  arc: 0.45,
  /** The room by an edge or a wall that a spoon needs, for the fingertip to get behind it. */
  behind: 0.055,
  /** How near another thing may come to an outline before that is not free. */
  free: 0.004,
} as const;

/** Where a thing has to go. */
export interface Aim { x: number; y: number; cos: number; sin: number }
const length = (x: number, y: number) => Math.sqrt(x * x + y * y);
const clamp = (v: number, low: number, high: number) => (v < low ? low : v > high ? high : v);
const ASK = { side: 1, thing: 16, block: 64 } as const;

/** Everything in the way of something of this radius, with the coins that the seed settles. */
const blocks = (w: Table, radius: number, spare: Record<Kind, number>, seed: number, but = -1, by?: number): Block[] => blocksOn(w, radius, spare, (k) => coin(seed, ASK.block + k), but, by);

/** The fingertip's next target, and how far it still has to walk before it can push: nothing when it is pushing. */
interface Go { to: [number, number]; far: number }
/** The fingertip on its way to a place, round everything. */
function walk(w: Table, seed: number, x: number, y: number): Go {
  const side = w[HEAD.side]!, fx = w[HEAD.finger]!, fy = w[HEAD.finger + 1]!, left = length(x - fx, y - fy);
  // The last bit is a tight fit now and then. It is straight on when nothing touches there.
  const tight = () => blocks(w, TIP, HABITS.touch, seed, -1, HABITS.touch.thali);
  if (left < HABITS.near && tight().every((b) => awayFromStep(b, fx, fy, x, y) >= Math.min(b.reach * b.reach, awayFrom(b, fx, fy) * 0.998))) return { to: [x, y], far: left };
  const tx = clamp(x, TIP, side - TIP), ty = clamp(y, TIP, side - TIP); let way = routeAmong(fx, fy, tx, ty, blocks(w, TIP, HABITS.walkBy, seed), TIP + 0.005, side);
  // Where there is no way with room to spare, it squeezes through.
  if (way.lost) way = routeAmong(fx, fy, tx, ty, tight(), TIP + 0.001, side);
  const dx = way.x - fx, dy = way.y - fy, d = length(dx, dy) || 1, lead = way.straight ? Math.min(d, HABITS.walk) : HABITS.walk;
  // A place that the edge keeps the fingertip away from is a push to try last.
  return { to: [fx + (dx / d) * lead, fy + (dy / d) * lead], far: way.far + (length(tx - x, ty - y) > 0.004 || (w[HEAD.walls]! > 0 && wallGap(w, disc(x, y, TIP)) < 0) ? 5 : 0) };
}

/** Turns to try when there is no room behind a disc: straight on first, then more and more to one side. */
const SIDEWAYS: readonly (readonly [number, number])[] = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.5, -1.5].map((a) => pointAt(a));
/** Which way to push a disc, and how far there is to go: straight to its outline, or round whatever is between, from a side with room for the fingertip. */
function wayFor(w: Table, seed: number, i: number, aim: Aim): { way: Way; dx: number; dy: number; straight: boolean } {
  const at = thingAt(i), x = w[at + PART.x]!, y = w[at + PART.y]!, side = w[HEAD.side]!, kind = kindOf(w, i) as Exclude<Kind, 'spoon'>, radius = FEAST[kind].radius, back = radius + TIP;
  const way = routeAmong(x, y, aim.x, aim.y, blocks(w, radius, HABITS.pushBy, seed, i), radius + 0.01, side), d = length(way.x - x, way.y - y) || 1, ox = (way.x - x) / d, oy = (way.y - y) / d;
  const near = nearby(w, x, y, back + TIP + 0.05, i);
  for (const [c, s] of SIDEWAYS) {
    const dx = ox * c - oy * s, dy = ox * s + oy * c, stand = disc(x - dx * back, y - dy * back, TIP);
    if (edgeGap(side, stand) >= 0 && wallGap(w, stand) >= 0 && near.every((o) => gap(stand, o) >= HABITS.elbow)) return { way, dx, dy, straight: dx === ox };
  }
  return { way, dx: ox, dy: oy, straight: true };
}
/** The things but this one that reach within so far of a place. */
function nearby(w: Table, x: number, y: number, far: number, but: number): Placed[] {
  const list: Placed[] = [];
  for (let i = 0; i < w[HEAD.things]!; i++) if (i !== but && here(w, i)) { const p = thing(w, i), reach = far + reachOf(p), dx = p.x - x, dy = p.y - y; if (dx * dx + dy * dy < reach * reach) list.push(p); }
  return list;
}
function pushDisc(w: Table, seed: number, i: number, aim: Aim): Go {
  const at = thingAt(i), x = w[at + PART.x]!, y = w[at + PART.y]!, kind = kindOf(w, i) as Exclude<Kind, 'spoon'>, back = FEAST[kind].radius + TIP, { way, dx, dy, straight } = wayFor(w, seed, i, aim);
  const fx = w[HEAD.finger]! - x, fy = w[HEAD.finger + 1]! - y, far = length(fx, fy), behind = -(fx * dx + fy * dy) / (far || 1), gentle = kind === 'tumbler';
  // Behind it, or nearly: push. The target is on the line through the middle, so the fingertip slides round the rim to it.
  if (far < back + (gentle ? 0.026 : 0.02) && behind > 0.7) {
    const left = way.straight && straight ? way.far : 0.05, lead = clamp(left * HABITS.ease, HABITS.least, HABITS.push[kind]) * clamp((behind - 0.7) / 0.25, 0.1, 1), wrong = fx * dy - fy * dx;
    return { to: [x - dx * back + dx * lead - dy * wrong * 0.6, y - dy * back + dy * lead + dx * wrong * 0.6], far: 0 };
  }
  const spare = gentle ? 0.018 : 0.008;
  return walk(w, seed, x - dx * (back + spare), y - dy * (back + spare));
}

interface Pose { x: number; y: number; angle: number }
/** How far out along the spoon a push has to be for it to turn on a circle of radius one. */
const LEVER = (SPEC.spoon.length * SPEC.spoon.length) / 12, FAR_OUT = LEVER / HABITS.curve, QUARTER = PI / 2;

/**
 * How sharply to bend, for each table width of the way, so as to arrive at a place facing a set way: Park and Kuipers'
 * control law for a smooth ride (2011). Theirs swings out in a wider arc the further there is to go. Here the arc stays
 * the same size, so a spoon goes nearly straight across a big table and swings in at the end.
 */
function bendTo(from: Pose, to: Pose): number {
  const dx = to.x - from.x, dy = to.y - from.y, sight = angleOf(dx, dy), toFace = wrap(to.angle - sight) * Math.min(1, HABITS.arc / (length(dx, dy) || 1)), faces = wrap(from.angle - sight), { turn, keen } = HABITS.ride;
  const bend = -(keen * (faces - angleOf(1, -turn * toFace)) + (1 + turn / (1 + turn * turn * toFace * toFace)) * pointAt(faces)[1]) / Math.max(length(dx, dy), HABITS.ride.near);
  return clamp(bend, -1 / HABITS.curve, 1 / HABITS.curve);
}

/** The things that a ride may come near, with the tumblers told apart. */
interface Crowd { soft: Placed[]; stiff: Placed[]; w: Table }
/** What a spoon at this pose, with the fingertip at that place beside it, would be too close to, as a cost. A tumbler counts most. */
function crowded({ soft, stiff, w }: Crowd, p: Pose, tipX: number, tipY: number): number {
  const [c, s] = pointAt(p.angle), spoon = spoonAt(p.x, p.y, c, s), tip = disc(tipX, tipY, TIP), side = w[HEAD.side]!, { fear, room } = HABITS;
  const near = (o: Placed, spare: number) => { const reach = SPOON.end + 2 * TIP + reachOf(o) + spare, dx = o.x - p.x, dy = o.y - p.y; return dx * dx + dy * dy < reach * reach; };
  let cost = 0;
  for (const o of soft) if (near(o, 0.01)) { if (gap(spoon, o) < 0.004) cost += fear.thali; if (gap(tip, o) < 0.002) cost += fear.thali * 2; }
  for (const o of stiff) if (near(o, room.spoon)) { const spare = Math.min(gap(spoon, o), gap(tip, o)); if (spare < room.spoon) cost += fear.tumbler * (spare < room.spoon / 2 ? 2 : 1); }
  // By the edge or a wall nothing can get behind a spoon any more, so it keeps a fingertip's room there.
  const stand = Math.min(edgeGap(side, spoon), w[HEAD.walls]! ? wallGap(w, spoon) : Infinity), out = edgeGap(side, tip) < 0 || (w[HEAD.walls]! > 0 && wallGap(w, tip) < 0);
  if (stand < 0.02 || out) cost += fear.wall; else if (stand < HABITS.behind) cost += fear.wall / 2;
  return cost;
}
/** What it costs to ride into a wall: more than any way round it. */
const THROUGH = 4, DEEP = 0.02;
/** Rides to a place on paper, and says what it costs, whether it arrives facing right, and whether the way is free. */
function ride(crowd: Crowd, side: 1 | -1, from: Pose, to: Pose): { cost: number; free: boolean; good: boolean } {
  const pace = 0.03, most = Math.max(HABITS.ride.most, 2 * length(to.x - from.x, to.y - from.y)); let { x, y, angle } = from, cost = 0, free = true;
  for (let far = 0; far < most; far += pace) {
    const [c, s] = pointAt(angle), left = length(to.x - x, to.y - y), wrong = Math.abs(wrap(to.angle - angle)), press = crowded(crowd, { x, y, angle: angle - side * QUARTER }, x - c * (SPOON.thick + TIP), y - s * (SPOON.thick + TIP));
    cost += 2.2 * pace + press; if (press > 0) free = false;
    if (left < pace) return { cost: cost + wrong * 0.2, free, good: wrong < HABITS.ride.square };
    const mid = angle + (bendTo({ x, y, angle }, to) * pace) / 2, [mc, ms] = pointAt(mid);
    if (crowd.w[HEAD.walls]! && far > 0 && wallGap(crowd.w, spoonAt(x, y, ...pointAt(angle - side * QUARTER))) < -DEEP) return { cost: cost + THROUGH + left, free: false, good: false };
    x += mc * pace; y += ms * pace; angle = 2 * mid - angle;
  }
  return { cost: cost + 1, free: false, good: false };
}

/** A push on the spoon: toward one side, this far out from its middle toward the bowl, and how far there is still to go. Or on one end, along the handle. */
interface Push { end: boolean; side: 1 | -1; at: number; bend: number; far: number; /** At an end: how far beside the handle's own line, when a wall is on the other side. */ beside?: number }
/** Where the fingertip stands for a push: beside the spoon, or at one end of it. */
function standFor(p: Pose, k: Pick<Push, 'end' | 'side' | 'at' | 'beside'>, spare: number): [number, number] {
  const [c, s] = pointAt(p.angle), back = (k.end ? SPOON.end : SPOON.thick) + TIP + spare, b = k.beside ?? 0;
  return k.end ? [p.x - k.side * c * back - s * b, p.y - k.side * s * back + c * b] : [p.x + k.at * c + k.side * s * back, p.y + k.at * s - k.side * c * back];
}

function pushFor(w: Table, seed: number, i: number, aim: Aim): Push {
  const at = thingAt(i), x = w[at + PART.x]!, y = w[at + PART.y]!, ux = w[at + PART.cos]!, uy = w[at + PART.sin]!, axis = angleOf(ux, uy), { x: gx, y: gy } = aim, goalAxis = angleOf(aim.cos, aim.sin), now = { x, y, angle: axis }, table = w[HEAD.side]!;
  const fx = w[HEAD.finger]!, fy = w[HEAD.finger + 1]!, out = (fx - x) * ux + (fy - y) * uy, off = (fy - y) * ux - (fx - x) * uy, faces: 1 | -1 = off < 0 ? 1 : -1;
  // What is left, as the spoon sees it: along itself, to its side, and to turn.
  const along = (gx - x) * ux + (gy - y) * uy, across = (gy - y) * ux - (gx - x) * uy, turn = wrap(goalAxis - axis), { close, square, level } = HABITS.last;
  /** The last stretch, one thing at a time: turn it, slide it sideways, then nudge it along by its end. */
  const settle = (): Push => {
    if (Math.abs(turn) > square) { const side = Math.abs(across) > 0.006 ? (across > 0 ? 1 : -1) : faces; return { end: false, side, at: side * (turn > 0 ? 1 : -1) * FAR_OUT, bend: (turn > 0 ? 1 : -1) / HABITS.curve, far: Math.abs(turn) * HABITS.curve }; }
    if (Math.abs(across) > level) { const side = across > 0 ? 1 : -1, bend = clamp(turn / 0.04, -0.5 / HABITS.curve, 0.5 / HABITS.curve); return { end: false, side, at: side * bend * LEVER, bend, far: Math.abs(across) }; }
    return { end: true, side: along > 0 ? 1 : -1, at: 0, bend: 0, far: Math.abs(along) };
  };
  if (length(along, across) < close && Math.abs(turn) < 0.6) return settle();
  // Until then it is driven, from whichever side costs less. A waypoint comes first when something is in between.
  // The coins are for the walk to the spoon. Once the fingertip is beside it, only the table decides, so that every table has one right push.
  const beside = gap(fingertip(w), thing(w, i)) < HABITS.beside, spare = { thali: 0.01, katori: 0.01, spoon: 0.01, tumbler: HABITS.room.spoon }, around = blocks(w, SPOON.end, spare, seed, i).map((b) => (beside ? { ...b, coin: 0.5 } : b));
  const way = routeAmong(x, y, gx, gy, around, SPOON.end, table), lean = beside ? 0 : 0.08 * (2 * coin(seed, ASK.side) - 1), crowd: Crowd = { soft: [], stiff: [], w };
  for (let k = 0; k < w[HEAD.things]!; k++) if (k !== i && here(w, k)) { const p = thing(w, k), reach = length(gx - x, gy - y) + 0.6, dx = p.x - (x + gx) / 2, dy = p.y - (y + gy) / 2; if (dx * dx + dy * dy < reach * reach) (kindOf(w, k) === 'tumbler' ? crowd.stiff : crowd.soft).push(p); }
  let best: Push | null = null, least = Infinity, arrives = false;
  for (const side of [1, -1] as const) {
    const from = { x, y, angle: wrap(axis + side * QUARTER) }, [px, py] = standFor(now, { end: false, side, at: 0 }, 0), reach = length(px - fx, py - fy) + (side === faces && Math.abs(out) < SPOON.end ? 0 : HABITS.round) + side * lean + (standsFree(w, [px, py]) ? 0 : 1);
    const take = (to: Pose, more: number, cost: number) => { if (reach + more + cost < least) { const bend = bendTo(from, to); least = reach + more + cost; best = { end: false, side, at: side * bend * LEVER, bend, far: length(to.x - x, to.y - y) + more }; } };
    const goal = { x: gx, y: gy, angle: wrap(goalAxis + side * QUARTER) }, straight = ride(crowd, side, from, goal);
    take(goal, 0, straight.cost); arrives ||= straight.good;
    if (straight.free || way.straight) continue;
    const corner = { x: way.x, y: way.y, angle: angleOf(gx - way.x, gy - way.y) };
    take(corner, 2.2 * Math.max(0, way.far - length(way.x - x, way.y - y)) + 0.1, ride(crowd, side, from, corner).cost);
  }
  // Too near to swing round and arrive facing right: it is turned where it lies.
  const chosen: Push = !arrives && length(along, across) < HABITS.last.near ? settle() : best!;
  return w[HEAD.walls]! && (!standsFree(w, standFor(now, chosen, 0)) || (least >= THROUGH && ([1, -1] as const).some((side) => !standsFree(w, standFor(now, { end: false, side, at: 0 }, 0))))) ? alongWall(w, now) ?? chosen : chosen;
}
const standsFree = (w: Table, [x, y]: readonly [number, number]): boolean => { const tip = disc(x, y, TIP); return edgeGap(w[HEAD.side]!, tip) >= -0.004 && wallGap(w, tip) >= -0.004; };
/** The fingertip is wider than the handle, so by a wall it pushes a little beside the handle's line. */
const ASIDE = TIP - SPOON.thick + 0.002;
/** A spoon that lies flat against a wall: nothing gets behind it, so it is pushed along by an end, the shorter way to where the wall stops. */
function alongWall(w: Table, { x, y, angle }: Pose): Push | null {
  const [c, s] = pointAt(angle), ends = ([1, -1] as const).flatMap((side) => { const beside = [0, ASIDE, -ASIDE].find((b) => standsFree(w, standFor({ x, y, angle }, { end: true, side, at: 0, beside: b }, 0))); return beside === undefined ? [] : [{ side, beside }]; });
  for (let far = 0.03; far < 0.8; far += 0.03) for (const { side, beside } of ends) {
    const there = { x: x + side * c * far, y: y + side * s * far, angle }, spoon = spoonAt(there.x, there.y, c, s);
    if (edgeGap(w[HEAD.side]!, spoon) < 0) continue;
    if (([1, -1] as const).every((k) => standsFree(w, standFor(there, { end: false, side: k, at: 0 }, 0.01)))) return { end: true, side, at: 0, bend: 0, far: 0.1, beside };
  }
  return null;
}

function pushSpoon(w: Table, seed: number, i: number, aim: Aim): Go {
  const { end, side, at, bend, far, beside = 0 } = pushFor(w, seed, i, aim), t = thingAt(i), ux = w[t + PART.cos]!, uy = w[t + PART.sin]!, x = w[t + PART.x]!, y = w[t + PART.y]!, fx = w[HEAD.finger]! - x, fy = w[HEAD.finger + 1]! - y, out = fx * ux + fy * uy, off = fy * ux - fx * uy, axis = angleOf(ux, uy);
  const go = clamp(far * HABITS.ease, HABITS.least, HABITS.spoon);
  if (end) {
    // Along the handle: the fingertip stays on its line, as it stays behind a thali.
    if (out * side < -SPOON.end && out * side > -SPOON.end - TIP - 0.02 && Math.abs(off - beside) < 0.015) { const reach = side * (go - SPOON.end - TIP), back = beside - (off - beside) * 1.5; return { to: [x + ux * reach - uy * back, y + uy * reach + ux * back], far: 0 }; }
  } else if (off * side < 0 && Math.abs(off) < SPOON.thick + TIP + 0.03 && Math.abs(at - out) < HABITS.slip && Math.abs(out) < SPOON.end) {
    // The target is where the fingertip will be when the spoon has gone a little further, so that it leads the turn and does not trail behind it.
    const wrong = at - out, press = go * clamp(1.2 - Math.abs(wrong) / HABITS.slip, 0.15, 1), mid = axis + side * QUARTER + (bend * press) / 2, [mc, ms] = pointAt(mid), [nc, ns] = pointAt(axis + side * QUARTER + bend * press), lean = at + HABITS.slide * wrong, back = SPOON.thick + TIP - HABITS.press;
    return { to: [x + mc * press + side * ns * lean - nc * back, y + ms * press - side * nc * lean - ns * back], far: 0 };
  }
  return walk(w, seed, ...standFor({ x, y, angle: axis }, { end, side, at, beside }, 0.012));
}

const aimAt = (w: Table, j: number): Aim => { const o = outlineAt(w, j); return { x: w[o + 1]!, y: w[o + 2]!, cos: w[o + 3]!, sin: w[o + 4]! }; };
/** What the planner would push now, where to, and its next target. Null when everything is in place, or nothing can be done. */
export function choose(w: Table, episode: number): { i: number; aim: Aim; to: [number, number] } | null {
  // The coins are tossed again now and then, which gets it out of a place where it goes round in circles.
  const seed = pcg((episode + Math.floor(w[HEAD.step]! / HABITS.toss)) >>> 0);
  const { belongs, waits } = order(w), n = w[HEAD.things]!, finger = fingertip(w), shapes = Array.from({ length: n }, (_, i) => (here(w, i) ? thing(w, i) : null)), left: number[] = [];
  belongs.forEach((j, i) => {
    if (j < 0) return;
    const [close, fair] = HABITS.enough[kindOf(w, i)], off = farFrom(w, i, j);
    // Fairly close is close enough too, unless the fingertip is still pushing it.
    if (off > fair || (off > close && gap(finger, shapes[i]!) <= 0.015 && (kindOf(w, i) === 'spoon' ? pushSpoon : pushDisc)(w, seed, i, aimAt(w, j)).far === 0)) left.push(i);
  });
  /** What could be next, with the least that the walk to it can be. */
  const could: { i: number; aim: Aim; least: number }[] = [], block: number[] = [], offer = (i: number, aim: Aim) => could.push({ i, aim, least: Math.max(0, gap(finger, shapes[i]!)) * leaning(i) });
  const leaning = (i: number) => 0.85 + 0.3 * coin(seed, ASK.thing + i);
  for (const i of left) {
    const j = belongs[i]!, aim = aimAt(w, j), goal = shape(kindOf(w, i), aim.x, aim.y, aim.cos, aim.sin); let free = true;
    shapes.forEach((p, k) => { if (p && k !== i && gap(p, goal) < HABITS.free) { free = false; block.push(k); } });
    if (free && !waits[i]) offer(i, aim);
  }
  // Something that belongs nowhere, or that nothing else can be done about, is pushed off the outline that it lies on.
  const stuck = !could.length;
  for (const k of block) if (belongs[k]! < 0 || stuck) { const aim = asideFrom(w, k, belongs); if (aim) offer(k, aim); }
  // The shortest walk wins, a little longer or shorter as the coin for each thing says. Every step of a walk makes it shorter, so the choice holds.
  let best: { i: number; aim: Aim; to: [number, number] } | null = null, least = Infinity;
  for (const { i, aim, least: bound } of could.sort((a, b) => a.least - b.least || a.i - b.i)) {
    if (bound >= least) break;
    const { to, far } = (kindOf(w, i) === 'spoon' ? pushSpoon : pushDisc)(w, seed, i, aim), cost = far * leaning(i);
    if (cost < least) { least = cost; best = { i, aim, to }; }
  }
  return best;
}
/** The nearest place for a thing where it is off an outline and off every other one that is still empty. */
function asideFrom(w: Table, k: number, belongs: Int8Array): Aim | null {
  const p = thing(w, k), at = thingAt(k), side = w[HEAD.side]!, rest: Placed[] = [];
  for (let i = 0; i < w[HEAD.things]!; i++) if (i !== k && here(w, i)) rest.push(thing(w, i));
  for (let j = 0; j < w[HEAD.outlines]!; j++) if (belongs[k] !== j) { const a = aimAt(w, j); rest.push(shape(KINDS[w[outlineAt(w, j)]! - 1]!, a.x, a.y, a.cos, a.sin)); }
  for (let ring = 1; ring <= 40; ring++) for (let s = 0; s < 16; s++) {
    const [c, n] = pointAt((s * PI) / 8), q = { ...p, x: p.x + 0.02 * ring * c, y: p.y + 0.02 * ring * n };
    if (edgeGap(side, q) >= FEAST.layout.edge && wallGap(w, q) >= FEAST.layout.edge && rest.every((o) => gap(q, o) >= 0.02)) return { x: q.x, y: q.y, cos: w[at + PART.cos]!, sin: w[at + PART.sin]! };
  }
  return null;
}

/** How much of a way the fingertip may set out on, so that it never knocks into a tumbler that stands there. One that it is already pushing, it goes on pushing. */
function easy(w: Table, dx: number, dy: number): number {
  const d = length(dx, dy), touch = TIP + FEAST.tumbler.radius; let share = 1;
  if (d > 0) for (let i = 0; i < w[HEAD.things]!; i++) if (here(w, i) && kindOf(w, i) === 'tumbler') {
    const t = thingAt(i), x = w[t + PART.x]! - w[HEAD.finger]!, y = w[t + PART.y]! - w[HEAD.finger + 1]!, along = (x * dx + y * dy) / d, off = x * x + y * y - along * along;
    if (along <= 0 || off >= touch * touch) continue;
    const meets = along - Math.sqrt(touch * touch - off);
    if (meets > 0.004 && d > meets + HABITS.glass) share = Math.min(share, (meets + HABITS.glass) / d);
  }
  return share;
}
/** The planner's next move: where to tell the fingertip to go. */
export function nextMove(w: Table, seed: number): [number, number] {
  const next = choose(w, seed), fx = w[HEAD.finger]!, fy = w[HEAD.finger + 1]!, side = w[HEAD.side]!;
  const [x, y] = next?.to ?? [fx, fy];
  const far = length(x - fx, y - fy), share = Math.min(far > HABITS.lead ? HABITS.lead / far : 1, easy(w, x - fx, y - fy)), tidy = (v: number) => { const n = Math.round(clamp(v, 0, side) * 10000) / 10000; return n === 0 ? 0 : n; };
  return [tidy(fx + (x - fx) * share), tidy(fy + (y - fy) * share)];
}

/** The planner as one of the methods. Its plan is what it would do next on a copy of the table. */
export const drive = {
  method: 'planner' as const, fast: true,
  plan(_before: Table, now: Table, key: PlanKey): Plan {
    const copy = snapshot(now), moves = new Float64Array(2 * SPEC.policy.plans);
    for (let i = 0; i < SPEC.policy.plans; i++) { const to = nextMove(copy, key.seed); moves.set(to, 2 * i); move(copy, ...to); }
    return { moves };
  },
};
