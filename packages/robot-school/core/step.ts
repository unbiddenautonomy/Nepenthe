/**
 * The table's physics: four bodies seen from above, in fixed steps of a hundredth of a second. It uses only sums,
 * products, divisions and square roots of 64-bit numbers, which the language defines exactly, so every browser ends an
 * episode on the same bits. The order of the steps is part of the rules.
 *
 * Contacts are solved in the way Erin Catto calls sequential impulses: each contact in turn is pushed just enough to
 * stop it closing, what it was pushed so far is kept, and the whole list is gone through several times.
 */
import { SPOON } from './shapes.ts';
import { SPEC } from './spec.ts';
import { AT, PART, type World } from './world.ts';

const { time, finger, thali, spoon, tumbler, drag, rub, solve, part, partings, touch: slack } = SPEC, { dt } = time;

/** Fingertip, thali, spoon, tumbler: radius, one over the mass, and one over the resistance to turning. The fingertip does not turn. */
const R = [finger.radius, thali.radius, 0, tumbler.radius] as const;
const HEAVY = [1 / finger.mass, 1 / thali.mass, 1 / spoon.mass, 1 / tumbler.mass] as const;
const STIFF = [0, 2 / (thali.mass * thali.radius * thali.radius), 12 / (spoon.mass * spoon.length * spoon.length), 2 / (tumbler.mass * tumbler.radius * tumbler.radius)] as const;
/** The spoon as three discs for the walls: its bowl and the two ends of its handle. */
const KNOBS = [[SPOON.bowlAt, SPOON.bowl], [SPOON.half, SPOON.thick], [-SPOON.half, SPOON.thick]] as const;

/** The bodies while a step is worked out. */
const on = new Uint8Array(4), px = new Float64Array(4), py = new Float64Array(4), pc = new Float64Array(4), ps = new Float64Array(4), vx = new Float64Array(4), vy = new Float64Array(4), spin = new Float64Array(4);

/** The contacts of one step. The way out points from body a to body b. Body 4 is a wall, which nothing moves. */
const MOST = 32, WALL = 4;
const ca = new Uint8Array(MOST), cb = new Uint8Array(MOST), nx = new Float64Array(MOST), ny = new Float64Array(MOST), ax = new Float64Array(MOST), ay = new Float64Array(MOST), bx = new Float64Array(MOST), by = new Float64Array(MOST), give = new Float64Array(MOST), slip = new Float64Array(MOST), push = new Float64Array(MOST), hold = new Float64Array(MOST);
let many = 0;

/** What finds a contact hands it to: two bodies, the way out, how deep they overlap, and the touching point from each centre. */
type Found = (a: number, b: number, nx: number, ny: number, deep: number, ax: number, ay: number, bx: number, by: number) => void;

function between(a: number, b: number, found: Found): void {
  const dx = px[b]! - px[a]!, dy = py[b]! - py[a]!, reach = R[a]! + R[b]!, far = dx * dx + dy * dy;
  if (far >= reach * reach) return;
  const d = Math.sqrt(far), x = d > 0 ? dx / d : 1, y = d > 0 ? dy / d : 0;
  found(a, b, x, y, reach - d, x * R[a]!, y * R[a]!, -x * R[b]!, -y * R[b]!);
}

/** One disc against the spoon: first its straight middle, then its bowl. `flip` keeps the lower body first. */
function withSpoon(a: number, found: Found, flip: boolean): void {
  const dx = px[a]! - px[2]!, dy = py[a]! - py[2]!, c = pc[2]!, s = ps[2]!, reach = R[a]! + SPOON.end;
  if (dx * dx + dy * dy >= reach * reach) return;
  const along = dx * c + dy * s, at = along < -SPOON.half ? -SPOON.half : along > SPOON.half ? SPOON.half : along;
  touch(a, dx - at * c, dy - at * s, at * c, at * s, SPOON.thick, found, flip);
  touch(a, dx - SPOON.bowlAt * c, dy - SPOON.bowlAt * s, SPOON.bowlAt * c, SPOON.bowlAt * s, SPOON.bowl, found, flip);
}
function touch(a: number, dx: number, dy: number, ox: number, oy: number, r: number, found: Found, flip: boolean): void {
  const reach = R[a]! + r, far = dx * dx + dy * dy;
  if (far >= reach * reach) return;
  const d = Math.sqrt(far), x = d > 0 ? dx / d : 1, y = d > 0 ? dy / d : 0;
  if (flip) found(2, a, x, y, reach - d, ox + x * r, oy + y * r, -x * R[a]!, -y * R[a]!);
  else found(a, 2, -x, -y, reach - d, -x * R[a]!, -y * R[a]!, ox + x * r, oy + y * r);
}

function withWalls(a: number, ox: number, oy: number, r: number, found: Found): void {
  const x = px[a]! + ox, y = py[a]! + oy;
  if (x < r) found(a, WALL, -1, 0, r - x, ox - r, oy, 0, 0);
  if (x > 1 - r) found(a, WALL, 1, 0, x - 1 + r, ox + r, oy, 0, 0);
  if (y < r) found(a, WALL, 0, -1, r - y, ox, oy - r, 0, 0);
  if (y > 1 - r) found(a, WALL, 0, 1, y - 1 + r, ox, oy + r, 0, 0);
}

/** Every touching pair, in one fixed order: the lower body first, then the higher, and the walls last. */
function find(found: Found): void {
  if (on[1]) between(0, 1, found);
  if (on[2]) withSpoon(0, found, false);
  if (on[3]) between(0, 3, found);
  if (on[1] && on[2]) withSpoon(1, found, false);
  if (on[1] && on[3]) between(1, 3, found);
  if (on[2] && on[3]) withSpoon(3, found, true);
  for (let a = 0; a < 4; a++) {
    if (!on[a]) continue;
    if (a !== 2) { withWalls(a, 0, 0, R[a]!, found); continue; }
    for (const [at, r] of KNOBS) withWalls(2, at * pc[2]!, at * ps[2]!, r, found);
  }
}

const note: Found = (a, b, x, y, _deep, rax, ray, rbx, rby) => {
  const i = many++, wall = b === WALL, turnA = rax * y - ray * x, turnB = rbx * y - rby * x, slideA = rax * x + ray * y, slideB = rbx * x + rby * y;
  const mass = HEAVY[a]! + (wall ? 0 : HEAVY[b]!), sa = STIFF[a]!, sb = wall ? 0 : STIFF[b]!;
  ca[i] = a; cb[i] = b; nx[i] = x; ny[i] = y; ax[i] = rax; ay[i] = ray; bx[i] = rbx; by[i] = rby;
  give[i] = 1 / (mass + sa * turnA * turnA + sb * turnB * turnB); slip[i] = 1 / (mass + sa * slideA * slideA + sb * slideB * slideB);
  push[i] = 0; hold[i] = 0;
};

/** Gives both sides of a contact a knock of (x, y), away from each other. */
function knock(i: number, x: number, y: number): void {
  const a = ca[i]!, b = cb[i]!;
  vx[a]! -= x * HEAVY[a]!; vy[a]! -= y * HEAVY[a]!; spin[a]! -= (ax[i]! * y - ay[i]! * x) * STIFF[a]!;
  if (b === WALL) return;
  vx[b]! += x * HEAVY[b]!; vy[b]! += y * HEAVY[b]!; spin[b]! += (bx[i]! * y - by[i]! * x) * STIFF[b]!;
}
/** How fast the two sides part, along x and along y. */
let partX = 0, partY = 0;
function parting(i: number): void {
  const a = ca[i]!, b = cb[i]!;
  partX = -(vx[a]! - spin[a]! * ay[i]!); partY = -(vy[a]! + spin[a]! * ax[i]!);
  if (b !== WALL) { partX += vx[b]! - spin[b]! * by[i]!; partY += vy[b]! + spin[b]! * bx[i]!; }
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
  const wall = b === WALL, turnA = rax * y - ray * x, turnB = rbx * y - rby * x, ha = HEAVY[a]!, hb = wall ? 0 : HEAVY[b]!, sa = STIFF[a]!, sb = wall ? 0 : STIFF[b]!;
  const k = (deep * part) / (ha + hb + sa * turnA * turnA + sb * turnB * turnB);
  px[a]! -= x * k * ha; py[a]! -= y * k * ha; turnBy(a, -turnA * k * sa);
  if (!wall) { px[b]! += x * k * hb; py[b]! += y * k * hb; turnBy(b, turnB * k * sb); }
};

/** One hundredth of a second. */
export function step(w: World): void {
  // 2. The fingertip is drawn to its target by a spring and a damper, up to its speed limit.
  on[0] = 1; pc[0] = 1; ps[0] = 0; px[0] = w[AT.finger]!; py[0] = w[AT.finger + 1]!; spin[0] = 0;
  let fx = w[AT.fingerSpeed]!, fy = w[AT.fingerSpeed + 1]!;
  fx += dt * (finger.spring * (w[AT.target]! - px[0]!) - finger.damper * fx); fy += dt * (finger.spring * (w[AT.target + 1]! - py[0]!) - finger.damper * fy);
  const speed = Math.sqrt(fx * fx + fy * fy);
  if (speed > finger.speed) { fx = (fx / speed) * finger.speed; fy = (fy / speed) * finger.speed; }
  vx[0] = fx; vy[0] = fy;
  // 3. The table slows every object.
  for (let b = 1, at: number = AT.thali; b < 4; b++, at += 8) {
    on[b] = w[at] === 1 ? 1 : 0;
    if (!on[b]) continue;
    px[b] = w[at + PART.x]!; py[b] = w[at + PART.y]!; pc[b] = w[at + PART.cos]!; ps[b] = w[at + PART.sin]!;
    vx[b] = w[at + PART.vx]! * drag; vy[b] = w[at + PART.vy]! * drag; spin[b] = w[at + PART.spin]! * drag;
  }
  // 4 and 5. Whatever touches is stopped from closing.
  many = 0; find(note);
  if (many) for (let i = 0; i < solve; i++) solveOnce();
  let hardest = 0;
  for (let i = 0; i < many; i++) if ((ca[i] === 3 || cb[i] === 3) && push[i]! > hardest) hardest = push[i]!;
  // 6. Everything moves, and turns by its spin without a sine.
  for (let b = 0; b < 4; b++) {
    if (!on[b]) continue;
    px[b]! += dt * vx[b]!; py[b]! += dt * vy[b]!;
    turnBy(b, spin[b]! * dt);
  }
  // 7. What still overlaps is pushed apart.
  for (let i = 0; i < partings; i++) { deepest = 0; find(partThem); if (deepest <= slack) break; }
  // 8. A hard push tips the tumbler, and it stays tipped.
  w[AT.push] = hardest;
  if (hardest > tumbler.tip) w[AT.tipped] = 1;

  w[AT.step]! += 1;
  w[AT.finger] = px[0]!; w[AT.finger + 1] = py[0]!; w[AT.fingerSpeed] = vx[0]!; w[AT.fingerSpeed + 1] = vy[0]!;
  for (let b = 1, at: number = AT.thali; b < 4; b++, at += 8) {
    if (!on[b]) continue;
    w[at + PART.x] = px[b]!; w[at + PART.y] = py[b]!; w[at + PART.cos] = pc[b]!; w[at + PART.sin] = ps[b]!; w[at + PART.vx] = vx[b]!; w[at + PART.vy] = vy[b]!; w[at + PART.spin] = spin[b]!;
  }
}

/** One move: a new target for the fingertip, and a tenth of a second. A target off the table is held at its edge. */
export function move(w: World, x: number, y: number): void {
  w[AT.target] = x < 0 ? 0 : x > 1 ? 1 : x; w[AT.target + 1] = y < 0 ? 0 : y > 1 ? 1 : y;
  for (let i = 0; i < time.stepsPerMove; i++) step(w);
}
export const moveOf = (w: World): number => Math.floor(w[AT.step]! / time.stepsPerMove);
