/** Draws with the browser's own pen: the creature before Play, a race, and every frame where there is no WebGPU. */
import type { Frame } from '../core/body.ts';
import { STRETCH, type Ground, type Track } from '../core/ground.ts';
import type { Lane } from '../core/race.ts';
import { MARK, marksAt, PLACE, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import type { Colour, Ink, View } from '../gpu/field.ts';
import type { Course } from './course.ts';
import { NAME, SIZE, type RoomInk } from './look.ts';

const css = ([r, g, b, a]: Colour) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${a})`;
const { start, cell, cells } = SPEC.floor;

/** The cell of the floor that lies `i` cells from its start, and how much higher it lies there. A floor is flat past both ends, and a track has no ends. */
function under(floor: Ground | Track, i: number): { ground: Ground; at: number; up: number } {
  if (!('climb' in floor)) return { ground: floor, at: Math.min(cells - 1, Math.max(0, i)), up: 0 };
  const { from, long } = STRETCH, turn = Math.floor((i - from) / long);
  return { ground: floor.ground, at: i - turn * long, up: turn * floor.climb };
}

/** How wide a bone, a brace inside the trunk and a muscle are, in a body with a skeleton and in one without. Then how dark the skin over the trunk is. */
const BONY = { bone: 1, brace: 0.3, muscle: 0.6 }, LIMP = { bone: 0.5, brace: 0.5, muscle: 1 }, SKIN = 0.3;
/** The triangles between a body's bones, each as three places in its state, and the bones that belong to none: those of its legs. A body without a skeleton has no triangles. */
interface Flesh { trunk: (readonly [number, number, number])[]; limb: boolean[] }
const known = new WeakMap<Frame, Flesh>();
function fleshOf(frame: Frame): Flesh {
  const kept = known.get(frame); if (kept) return kept;
  const { points: P } = frame, joined = new Set<number>(), trunk: [number, number, number][] = [];
  for (let s = 0; s < frame.springs; s++) if (frame.muscle[s]! < 0) joined.add(frame.a[s]! * P + frame.b[s]!).add(frame.b[s]! * P + frame.a[s]!);
  for (let a = 0; a < P; a++) for (let b = a + 1; b < P; b++) if (joined.has(a * P + b)) for (let c = b + 1; c < P; c++) if (joined.has(a * P + c) && joined.has(b * P + c)) {
    // All of them turn the same way, so that two that overlap make no hole.
    const { x, y } = frame, left = (x[b]! - x[a]!) * (y[c]! - y[a]!) > (x[c]! - x[a]!) * (y[b]! - y[a]!); trunk.push(left ? [a * PLACE, b * PLACE, c * PLACE] : [a * PLACE, c * PLACE, b * PLACE]);
  }
  const flesh = { trunk, limb: Array.from({ length: frame.springs }, (_, s) => !trunk.some((three) => three.includes(PLACE * frame.a[s]!) && three.includes(PLACE * frame.b[s]!))) }; known.set(frame, flesh); return flesh;
}

/** Clears the canvas and lays the floor. Returns the pen, and where a place in the world lies on the canvas. */
function lay(canvas: HTMLCanvasElement, floor: Ground | Track, view: View, ink: Pick<Ink, 'floor' | 'edge' | 'ice' | 'line' | 'pale'>) {
  const pen = canvas.getContext('2d')!, { width, height } = canvas, one = width / view.wide, x = (at: number) => width / 2 + (at - view.x) * one, y = (at: number) => height / 2 - (at - view.y) * one;
  pen.clearRect(0, 0, width, height); pen.globalAlpha = 1; pen.lineCap = pen.lineJoin = 'round';
  const first = Math.floor((view.x - view.wide / 2 - start) / cell), row = Array.from({ length: Math.ceil(view.wide / cell) + 2 }, (_, k) => { const { ground, at, up } = under(floor, first + k), high = ground.height[at]! + up; return { left: x(start + (first + k) * cell), right: x(start + (first + k + 1) * cell), high: y(high), then: y(high + ground.rise[at]!), icy: ground.slide[at]! > 0.5 }; });
  for (const icy of [false, true]) {
    pen.fillStyle = css(icy ? ink.ice : ink.floor); pen.beginPath();
    for (const c of row) if (c.icy === icy) { pen.moveTo(c.left, height); pen.lineTo(c.left, c.high); pen.lineTo(c.right, c.then); pen.lineTo(c.right, height); }
    pen.fill();
  }
  pen.strokeStyle = css(ink.edge); pen.lineWidth = ink.line; pen.beginPath();
  for (const c of row) { pen.lineTo(c.left, c.high + ink.line / 2); pen.lineTo(c.right, c.then + ink.line / 2); }
  pen.stroke();
  /** A creature whose run is over is drawn paler. */
  const fade = (frame: Frame, state: Float32Array, home: number) => { pen.globalAlpha = state[home + marksAt(frame) + MARK.over] ? ink.pale : 1; };
  const crowd = (frame: Frame, state: Float32Array, creature: number, colour: Colour, thick: number) => {
    const home = creature * stride(frame); fade(frame, state, home);
    // Lines this thin need no round ends, which take longer to draw.
    pen.strokeStyle = css(colour); pen.lineWidth = thick; pen.lineCap = 'butt'; pen.beginPath();
    for (let s = 0; s < frame.springs; s++) { const a = home + PLACE * frame.a[s]!, b = home + PLACE * frame.b[s]!; pen.moveTo(x(state[a]!), y(state[a + 1]!)); pen.lineTo(x(state[b]!), y(state[b + 1]!)); }
    pen.stroke();
  };
  /** One creature in full. A muscle swells as it shortens. */
  const star = (frame: Frame, state: Float32Array, { muscle, bone, thick }: { muscle: Colour; bone: Colour; thick: number }) => {
    const slack = PLACE * frame.points, [strong, plain] = [css(muscle), css(bone)];
    fade(frame, state, 0); pen.fillStyle = plain;
    const { trunk, limb } = fleshOf(frame), wide = trunk.length ? BONY : LIMP, whole = pen.globalAlpha; pen.globalAlpha = whole * SKIN; pen.beginPath();
    for (const [a, b, c] of trunk) { pen.moveTo(x(state[a]!), y(state[a + 1]!)); pen.lineTo(x(state[b]!), y(state[b + 1]!)); pen.lineTo(x(state[c]!), y(state[c + 1]!)); pen.closePath(); }
    pen.fill(); pen.globalAlpha = whole;
    // Muscles lie under the bones of a body that has them.
    for (let s = frame.springs - 1; s >= 0; s--) {
      const a = PLACE * frame.a[s]!, b = PLACE * frame.b[s]!, m = frame.muscle[s]!;
      pen.strokeStyle = m < 0 ? plain : strong; pen.lineWidth = thick * (m < 0 ? (limb[s] ? wide.bone : wide.brace) : wide.muscle * (1 - 0.45 * state[slack + m]!));
      pen.beginPath(); pen.moveTo(x(state[a]!), y(state[a + 1]!)); pen.lineTo(x(state[b]!), y(state[b + 1]!)); pen.stroke();
    }
    pen.beginPath();
    for (let p = 0, o = 0; p < frame.points; p++, o += PLACE) { pen.moveTo(x(state[o]!), y(state[o + 1]!)); pen.arc(x(state[o]!), y(state[o + 1]!), thick * 0.8, 0, 7); }
    pen.fill(); pen.globalAlpha = 1;
  };
  return { pen, x, y, crowd, star };
}

/** What a creature that eats has: how full its store is, and where its food lies, if there is any. */
export interface Fare { full: number; food: { x: number; y: number } | null }
/** One creature in full, on its floor, with the food and the store over its head, or with what stands in its way. */
export function drawPlainly(canvas: HTMLCanvasElement, frame: Frame, one: Float32Array, view: View, ink: Ink & Pick<RoomInk, 'food'>, floor: Track, fare: Fare | null, course: Course | null): void {
  const { pen, x, y, star } = lay(canvas, floor, view, ink), long = (canvas.width / view.wide) * frame.length;
  if (fare?.food) { const wide = (SIZE.food.wide * long) / 2; pen.fillStyle = css(ink.food); pen.beginPath(); pen.arc(x(fare.food.x), y(fare.food.y) - wide, wide, 0, 7); pen.fill(); }
  // A hurdle grows out of the floor. A bar hangs down from above, and nobody gets over it.
  pen.fillStyle = css(ink.floor); pen.strokeStyle = css(ink.edge); pen.lineWidth = ink.line;
  for (const { kind, front, back } of course?.things ?? []) {
    pen.beginPath(); if (kind === 'bar') pen.rect(x(front), -ink.line, x(back) - x(front), y(course!.under) + ink.line); else [[front - cell, 0], [front, course!.up], [back, course!.up], [back + cell, 0]].forEach(([at, up]) => pen.lineTo(x(at!), y(up!) + ink.line / 2));
    pen.fill(); pen.stroke();
  }
  star(frame, one, { ...ink, thick: ink.thickStar });
  if (!fare) return;
  let middle = 0, high = -Infinity; for (let p = 0; p < frame.points; p++) { middle += one[p * PLACE]! / frame.points; high = Math.max(high, one[p * PLACE + 1]!); }
  const { wide, high: tall, over } = SIZE.food.store, left = x(middle) - (wide * long) / 2, top = y(high) - over * long, box = (share: number) => { pen.beginPath(); pen.roundRect(left, top, Math.max(share * wide, tall) * long, tall * long, (tall * long) / 2); };
  box(1); pen.fillStyle = css(ink.edge); pen.fill(); box(fare.full); pen.fillStyle = css(ink.food); pen.fill();
}
/** A swarm on its floor, where there is no GPU to draw it. */
export function drawSwarm(canvas: HTMLCanvasElement, frame: Frame, state: Float32Array, view: View, ink: Ink, floor: Track): void {
  const { crowd } = lay(canvas, floor, view, ink);
  for (let i = state.length / stride(frame) - 1; i >= 0; i--) crowd(frame, state, i, ink.crowd, ink.thick);
}

/** One or two creatures with their names over them. The first is the visitor's, and it is drawn last and thicker. */
export function drawRacers(canvas: HTMLCanvasElement, ground: Ground, lanes: readonly Lane[], names: readonly string[], view: View, ink: RoomInk, sharp: number): void {
  const { pen, x, y, star } = lay(canvas, ground, view, { ...ink, line: ink.line * sharp });
  for (let i = lanes.length - 1; i >= 0; i--) {
    const { frame, state } = lanes[i]!, high = Math.max(...frame.x.map((_, p) => state[p * PLACE + 1]!)), middle = frame.x.reduce((sum, _, p) => sum + state[p * PLACE]!, 0) / frame.points;
    star(frame, state, i ? { muscle: ink.rival, bone: ink.rival, thick: ink.thickRival * sharp } : { ...ink, thick: ink.thickStar * sharp });
    pen.fillStyle = ink.words; pen.font = `600 ${NAME.size * sharp}px ${ink.font}`; pen.textAlign = 'center';
    // The two names stand on two lines, so that neither covers the other while the racers are side by side.
    pen.fillText(names[i]!, x(middle), y(high) - (i ? NAME.house : NAME.mine) * sharp);
  }
}
