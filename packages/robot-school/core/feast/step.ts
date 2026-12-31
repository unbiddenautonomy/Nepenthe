/**
 * The big table's physics. It is the small table's (`core/step.ts`) for any number of things: the same steps in the
 * same order, on sums, products, divisions and square roots alone, so every browser ends an episode on the same bits.
 */
import { SPOON } from '../shapes.ts';
import { SPEC } from '../spec.ts';
import { FEAST, KINDS } from './spec.ts';
import { HEAD, PART, thingAt, wallAt, type Table } from './world.ts';

const { time, finger, drag, rub, solve, part, partings, touch: slack } = SPEC, { dt } = time, { thali, katori, spoon, tumbler } = FEAST;

/** By kind, with the fingertip as kind 0: the radius of a disc, one over the mass, one over the resistance to turning, and how far any of it reaches. */
const round = (mass: number, radius: number) => 2 / (mass * radius * radius);
const RADIUS = [finger.radius, thali.radius, katori.radius, 0, tumbler.radius], LIGHT = [1 / finger.mass, 1 / thali.mass, 1 / katori.mass, 1 / spoon.mass, 1 / tumbler.mass];
const LOOSE = [0, round(thali.mass, thali.radius), round(katori.mass, katori.radius), 12 / (spoon.mass * spoon.length * spoon.length), round(tumbler.mass, tumbler.radius)], REACH = RADIUS.map((r) => r || SPOON.end);
const A_SPOON = KINDS.indexOf('spoon') + 1, A_TUMBLER = KINDS.indexOf('tumbler') + 1;
/** The spoon as three discs: its bowl and the two ends of its handle. The bar between the ends is told apart. */
const KNOBS = [[SPOON.bowlAt, SPOON.bowl], [SPOON.half, SPOON.thick], [-SPOON.half, SPOON.thick]] as const;

/** The bodies while a step is worked out: the fingertip, the things, and last of all whatever never moves. */
const BODIES = FEAST.most.things + 2, FIXED = BODIES - 1; // kind 0 is the fingertip, and a kind under zero is off the table
const floats = (n: number) => new Float64Array(n);
const kind = new Int8Array(BODIES), px = floats(BODIES), py = floats(BODIES), pc = floats(BODIES), ps = floats(BODIES), vx = floats(BODIES), vy = floats(BODIES), spin = floats(BODIES), light = floats(BODIES), loose = floats(BODIES);
/** Pairs that are near enough to touch in this step. */
const PAIRS = 512, pairA = new Uint8Array(PAIRS), pairB = new Uint8Array(PAIRS), NEAR = 0.03;
let pairs = 0;
/** The contacts of one step. The way out points from body a to body b. */
const MOST = 512, ca = new Uint8Array(MOST), cb = new Uint8Array(MOST), nx = floats(MOST), ny = floats(MOST), ax = floats(MOST), ay = floats(MOST), bx = floats(MOST), by = floats(MOST), give = floats(MOST), slip = floats(MOST), push = floats(MOST), hold = floats(MOST);
let many = 0;

/** What finds a contact hands it to: two bodies, the way out, how deep they overlap, and the touching point from each centre. */
type Found = (a: number, b: number, nx: number, ny: number, deep: number, ax: number, ay: number, bx: number, by: number) => void;

/** Two discs, each at some way from the middle of the body that it belongs to. `dx` and `dy` lead from the one middle to the other. */
function discs(dx: number, dy: number, a: number, aox: number, aoy: number, ra: number, b: number, box: number, boy: number, rb: number, found: Found): void {
  const ex = dx + (box - aox), ey = dy + (boy - aoy), reach = ra + rb, far = ex * ex + ey * ey;
  if (far >= reach * reach) return;
  const d = Math.sqrt(far), x = d > 0 ? ex / d : 1, y = d > 0 ? ey / d : 0;
  found(a, b, x, y, reach - d, aox + x * ra, aoy + y * ra, box - x * rb, boy - y * rb);
}
/** Where along the straight middle of a spoon a place is nearest, told from the spoon's own middle. */
function alongBar(x: number, y: number, c: number, s: number): number {
  const along = x * c + y * s;
  return along < -SPOON.half ? -SPOON.half : along > SPOON.half ? SPOON.half : along;
}
/** The lower body comes first in every contact, as on the small table. */
function touching(a: number, b: number, found: Found): void {
  const spoonA = kind[a] === A_SPOON, spoonB = kind[b] === A_SPOON, ra = RADIUS[kind[a]!]!, rb = RADIUS[kind[b]!]!, dx = px[b]! - px[a]!, dy = py[b]! - py[a]!;
  if (!spoonA && !spoonB) { discs(dx, dy, a, 0, 0, ra, b, 0, 0, rb, found); return; }
  const ca = pc[a]!, sa = ps[a]!, cb = pc[b]!, sb = ps[b]!, { bowl, bowlAt, thick } = SPOON;
  if (!spoonA) { const at = alongBar(-dx, -dy, cb, sb); discs(dx, dy, a, 0, 0, ra, b, at * cb, at * sb, thick, found); discs(dx, dy, a, 0, 0, ra, b, bowlAt * cb, bowlAt * sb, bowl, found); return; }
  if (!spoonB) { const at = alongBar(dx, dy, ca, sa); discs(dx, dy, a, at * ca, at * sa, thick, b, 0, 0, rb, found); discs(dx, dy, a, bowlAt * ca, bowlAt * sa, bowl, b, 0, 0, rb, found); return; }
  // Two spoons: each one's bowl and ends against the other's middle, and the two bowls.
  for (const [k, r] of KNOBS) { const at = alongBar(k * ca - dx, k * sa - dy, cb, sb); discs(dx, dy, a, k * ca, k * sa, r, b, at * cb, at * sb, thick, found); }
  for (const [k, r] of KNOBS) { const at = alongBar(k * cb + dx, k * sb + dy, ca, sa); discs(dx, dy, a, at * ca, at * sa, thick, b, k * cb, k * sb, r, found); }
  discs(dx, dy, a, bowlAt * ca, bowlAt * sa, bowl, b, bowlAt * cb, bowlAt * sb, bowl, found);
}
function edges(a: number, ox: number, oy: number, r: number, side: number, found: Found): void {
  const x = px[a]! + ox, y = py[a]! + oy;
  if (x < r) found(a, FIXED, -1, 0, r - x, ox - r, oy, 0, 0);
  if (x > side - r) found(a, FIXED, 1, 0, x - side + r, ox + r, oy, 0, 0);
  if (y < r) found(a, FIXED, 0, -1, r - y, ox, oy - r, 0, 0);
  if (y > side - r) found(a, FIXED, 0, 1, y - side + r, ox, oy + r, 0, 0);
}
/** A disc of body a against a fixed wall. */
function onWall(w: Table, k: number, a: number, ox: number, oy: number, r: number, found: Found): void {
  const at = wallAt(w, k), x1 = w[at]!, y1 = w[at + 1]!, dx = w[at + 2]! - x1, dy = w[at + 3]! - y1, size = dx * dx + dy * dy, x = px[a]! + ox, y = py[a]! + oy;
  let t = size > 0 ? ((x - x1) * dx + (y - y1) * dy) / size : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  discs(x1 + t * dx - px[a]!, y1 + t * dy - py[a]!, a, ox, oy, r, FIXED, 0, 0, w[at + 4]!, found);
}
/** A round end of a wall against the straight middle of a spoon, which may be longer than the wall. */
function endOnBar(x: number, y: number, r: number, s: number, found: Found): void {
  const c = pc[s]!, n = ps[s]!, along = (x - px[s]!) * c + (y - py[s]!) * n;
  if (along <= -SPOON.half || along >= SPOON.half) return;
  discs(x - px[s]!, y - py[s]!, s, along * c, along * n, SPOON.thick, FIXED, 0, 0, r, found);
}

/** Every touching pair, in one fixed order: things against each other first, then against the walls and the edge. */
function find(w: Table, n: number, found: Found): void {
  for (let i = 0; i < pairs; i++) touching(pairA[i]!, pairB[i]!, found);
  const side = w[HEAD.side]!, walls = w[HEAD.walls]!;
  for (let a = 0; a <= n; a++) {
    if (kind[a]! < 0) continue;
    const reach = REACH[kind[a]!]!, x = px[a]!, y = py[a]!, byEdge = x < reach || y < reach || x > side - reach || y > side - reach;
    if (!walls && !byEdge) continue;
    if (kind[a] !== A_SPOON) { for (let k = 0; k < walls; k++) onWall(w, k, a, 0, 0, reach, found); if (byEdge) edges(a, 0, 0, reach, side, found); continue; }
    for (let k = 0; k < walls; k++) { for (const [at, r] of KNOBS) onWall(w, k, a, at * pc[a]!, at * ps[a]!, r, found); const at = wallAt(w, k); endOnBar(w[at]!, w[at + 1]!, w[at + 4]!, a, found); endOnBar(w[at + 2]!, w[at + 3]!, w[at + 4]!, a, found); }
    if (byEdge) for (const [at, r] of KNOBS) edges(a, at * pc[a]!, at * ps[a]!, r, side, found);
  }
}

const note: Found = (a, b, x, y, _deep, rax, ray, rbx, rby) => {
  if (many === MOST) return;
  const i = many++, turnA = rax * y - ray * x, turnB = rbx * y - rby * x, slideA = rax * x + ray * y, slideB = rbx * x + rby * y, mass = light[a]! + light[b]!, sa = loose[a]!, sb = loose[b]!;
  ca[i] = a; cb[i] = b; nx[i] = x; ny[i] = y; ax[i] = rax; ay[i] = ray; bx[i] = rbx; by[i] = rby;
  give[i] = 1 / (mass + sa * turnA * turnA + sb * turnB * turnB); slip[i] = 1 / (mass + sa * slideA * slideA + sb * slideB * slideB);
  push[i] = 0; hold[i] = 0;
};
/** Gives both sides of a contact a knock of (x, y), away from each other. */
function knock(i: number, x: number, y: number): void {
  const a = ca[i]!, b = cb[i]!;
  vx[a]! -= x * light[a]!; vy[a]! -= y * light[a]!; spin[a]! -= (ax[i]! * y - ay[i]! * x) * loose[a]!;
  vx[b]! += x * light[b]!; vy[b]! += y * light[b]!; spin[b]! += (bx[i]! * y - by[i]! * x) * loose[b]!;
}
/** How fast the two sides part, along x and along y. */
let partX = 0, partY = 0;
function parting(i: number): void {
  const a = ca[i]!, b = cb[i]!;
  partX = vx[b]! - spin[b]! * by[i]! - (vx[a]! - spin[a]! * ay[i]!); partY = vy[b]! + spin[b]! * bx[i]! - (vy[a]! + spin[a]! * ax[i]!);
}
function solveOnce(): void {
  for (let i = 0; i < many; i++) {
    const x = nx[i]!, y = ny[i]!;
    parting(i);
    const before = push[i]!, more = before - (partX * x + partY * y) * give[i]!, now = more > 0 ? more : 0;
    push[i] = now; knock(i, x * (now - before), y * (now - before));
    parting(i);
    const most = rub * now, held = hold[i]!, want = held - (partY * x - partX * y) * slip[i]!, kept = want > most ? most : want < -most ? -most : want;
    hold[i] = kept; knock(i, -y * (kept - held), x * (kept - held));
  }
}

/** Overlaps found on the way through one parting. */
let deepest = 0;
/** Turns a body by a small angle, given as a sideways step at length one. */
function turnBy(b: number, small: number): void {
  if (small === 0) return;
  const c = pc[b]! - ps[b]! * small, s = ps[b]! + pc[b]! * small, n = Math.sqrt(c * c + s * s);
  pc[b] = c / n; ps[b] = s / n;
}
const partThem: Found = (a, b, x, y, deep, rax, ray, rbx, rby) => {
  if (deep > deepest) deepest = deep;
  const turnA = rax * y - ray * x, turnB = rbx * y - rby * x, ha = light[a]!, hb = light[b]!, sa = loose[a]!, sb = loose[b]!, k = (deep * part) / (ha + hb + sa * turnA * turnA + sb * turnB * turnB);
  px[a]! -= x * k * ha; py[a]! -= y * k * ha; turnBy(a, -turnA * k * sa);
  if (b !== FIXED) { px[b]! += x * k * hb; py[b]! += y * k * hb; turnBy(b, turnB * k * sb); }
};

/** One hundredth of a second. */
export function step(w: Table): void {
  const n = w[HEAD.things]!;
  // The fingertip is drawn to its target by a spring and a damper, up to its speed limit.
  kind[0] = 0; pc[0] = 1; ps[0] = 0; spin[0] = 0; light[0] = LIGHT[0]!; loose[0] = 0; px[0] = w[HEAD.finger]!; py[0] = w[HEAD.finger + 1]!;
  let fx = w[HEAD.speed]!, fy = w[HEAD.speed + 1]!;
  fx += dt * (finger.spring * (w[HEAD.target]! - px[0]!) - finger.damper * fx); fy += dt * (finger.spring * (w[HEAD.target + 1]! - py[0]!) - finger.damper * fy);
  const speed = Math.sqrt(fx * fx + fy * fy);
  if (speed > finger.speed) { fx = (fx / speed) * finger.speed; fy = (fy / speed) * finger.speed; }
  vx[0] = fx; vy[0] = fy;
  // The table slows every thing.
  for (let b = 1, at = thingAt(0); b <= n; b++, at += PART.size) {
    const k = w[at]!; kind[b] = k;
    if (k < 0) continue;
    light[b] = LIGHT[k]!; loose[b] = LOOSE[k]!;
    px[b] = w[at + PART.x]!; py[b] = w[at + PART.y]!; pc[b] = w[at + PART.cos]!; ps[b] = w[at + PART.sin]!; vx[b] = w[at + PART.vx]! * drag; vy[b] = w[at + PART.vy]! * drag; spin[b] = w[at + PART.spin]! * drag;
  }
  light[FIXED] = 0; loose[FIXED] = 0; vx[FIXED] = 0; vy[FIXED] = 0; spin[FIXED] = 0;
  // Whatever touches is stopped from closing.
  pairs = 0;
  for (let a = 0; a <= n; a++) if (kind[a]! >= 0) for (let b = a + 1; b <= n; b++) {
    if (kind[b]! < 0) continue;
    const dx = px[b]! - px[a]!, dy = py[b]! - py[a]!, reach = REACH[kind[a]!]! + REACH[kind[b]!]! + NEAR;
    if (dx * dx + dy * dy < reach * reach && pairs < PAIRS) { pairA[pairs] = a; pairB[pairs] = b; pairs++; }
  }
  many = 0; find(w, n, note);
  if (many) for (let i = 0; i < solve; i++) solveOnce();
  // A hard push tips a tumbler, and it stays tipped.
  let hardest = 0;
  for (let i = 0; i < many; i++) for (let k = 0; k < 2; k++) {
    const b = k ? cb[i]! : ca[i]!; if (kind[b] !== A_TUMBLER) continue;
    if (push[i]! > hardest) hardest = push[i]!;
    if (push[i]! > tumbler.tip) w[thingAt(b - 1) + PART.tipped] = 1;
  }
  w[HEAD.push] = hardest;
  // Everything moves, and turns by its spin without a sine.
  for (let b = 0; b <= n; b++) if (kind[b]! >= 0) { px[b]! += dt * vx[b]!; py[b]! += dt * vy[b]!; turnBy(b, spin[b]! * dt); }
  // What still overlaps is pushed apart.
  for (let i = 0; i < partings; i++) { deepest = 0; find(w, n, partThem); if (deepest <= slack) break; }

  w[HEAD.step]! += 1;
  w[HEAD.finger] = px[0]!; w[HEAD.finger + 1] = py[0]!; w[HEAD.speed] = vx[0]!; w[HEAD.speed + 1] = vy[0]!;
  for (let b = 1, at = thingAt(0); b <= n; b++, at += PART.size) if (kind[b]! >= 0) {
    w[at + PART.x] = px[b]!; w[at + PART.y] = py[b]!; w[at + PART.cos] = pc[b]!; w[at + PART.sin] = ps[b]!; w[at + PART.vx] = vx[b]!; w[at + PART.vy] = vy[b]!; w[at + PART.spin] = spin[b]!;
  }
}

/** One move: a new target for the fingertip, and a tenth of a second. A target off the table is held at its edge. */
export function move(w: Table, x: number, y: number): void {
  const side = w[HEAD.side]!;
  w[HEAD.target] = x < 0 ? 0 : x > side ? side : x; w[HEAD.target + 1] = y < 0 ? 0 : y > side ? side : y;
  for (let i = 0; i < time.stepsPerMove; i++) step(w);
}
export const moveOf = (w: Table): number => Math.floor(w[HEAD.step]! / time.stepsPerMove);
