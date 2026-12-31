/** Draws with the browser's own pen: the creature before Play, a race, and every frame where there is no WebGPU. */
import type { Frame } from '../core/body.ts';
import { STRETCH, type Ground, type Track } from '../core/ground.ts';
import type { Lane } from '../core/race.ts';
import { MARK, marksAt, PLACE, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import type { Colour, Ink, View } from '../gpu/field.ts';
import type { Course } from './course.ts';
import { NAME, type Hide, type RoomInk } from './look.ts';
import { shapesOf, skinOf } from './skin.ts';
import type { Tone } from '../zoo/skins.ts';

const css = ([r, g, b, a]: Colour) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${a})`;
const { start, cell, cells } = SPEC.floor;

/** The cell of the floor that lies `i` cells from its start, and how much higher it lies there. A floor is flat past both ends, and a track has no ends. */
function under(floor: Ground | Track, i: number): { ground: Ground; at: number; up: number } {
  if (!('climb' in floor)) return { ground: floor, at: Math.min(cells - 1, Math.max(0, i)), up: 0 };
  const { from, long } = STRETCH, turn = Math.floor((i - from) / long);
  return { ground: floor.ground, at: i - turn * long, up: turn * floor.climb };
}

/** A clean canvas of the same size, which nobody sees by itself. */
let spare: CanvasRenderingContext2D | undefined;
function veil({ width, height }: HTMLCanvasElement): CanvasRenderingContext2D {
  spare ??= document.createElement('canvas').getContext('2d')!; const { canvas } = spare;
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; } else spare.clearRect(0, 0, width, height);
  spare.lineCap = spare.lineJoin = 'round'; return spare;
}
/** Clears the canvas and lays the floor. Returns the pen, and where a place in the world lies on the canvas. */
function lay(canvas: HTMLCanvasElement, floor: Ground | Track, view: View, ink: Ink) {
  const pen = canvas.getContext('2d')!, { width, height } = canvas, one = width / view.wide, x = (at: number) => width / 2 + (at - view.x) * one, y = (at: number) => height / 2 - (at - view.y) * one;
  pen.clearRect(0, 0, width, height); pen.globalAlpha = 1; pen.lineCap = pen.lineJoin = 'round';
  const first = Math.floor((view.x - view.wide / 2 - start) / cell), row = Array.from({ length: Math.ceil(view.wide / cell) + 2 }, (_, k) => { const { ground, at, up } = under(floor, first + k), high = ground.height[at]! + up; return { left: x(start + (first + k) * cell), right: x(start + (first + k + 1) * cell), high: y(high), then: y(high + ground.rise[at]!), icy: ground.slide[at]! > 0.5 }; });
  for (const icy of [false, true]) {
    // It is lighter where it meets the wall, as a floor that is seen from low down.
    const [r, g, b] = icy ? ink.ice : ink.floor, top = Math.min(height - 1, ...row.map((c) => c.high)), depth = pen.createLinearGradient(0, top, 0, height); depth.addColorStop(0, css([r, g, b, 0.45])); depth.addColorStop(1, css([r, g, b, 1]));
    pen.fillStyle = depth; pen.beginPath();
    for (const c of row) if (c.icy === icy) { pen.moveTo(c.left, height); pen.lineTo(c.left, c.high); pen.lineTo(c.right, c.then); pen.lineTo(c.right, height); }
    pen.fill();
  }
  pen.strokeStyle = css(ink.edge); pen.lineWidth = ink.line; pen.beginPath();
  for (const c of row) { pen.lineTo(c.left, c.high + ink.line / 2); pen.lineTo(c.right, c.then + ink.line / 2); }
  pen.stroke();
  /** A creature whose run is over is drawn paler. */
  const shown = (frame: Frame, state: Float32Array, home: number) => (state[home + marksAt(frame) + MARK.over] ? ink.pale : 1);
  const crowd = (frame: Frame, state: Float32Array, creature: number, { crowd, front, back, herd, thick }: Ink) => {
    const home = creature * stride(frame), { girths } = skinOf(frame), widths = new Set(girths), over = shown(frame, state, home), near = (1 - creature / herd) * over, solid = creature < herd, mixed = (k: 0 | 1 | 2) => back[k] + (front[k] - back[k]) * near;
    pen.globalAlpha = solid ? 1 : over; pen.strokeStyle = css(solid ? [mixed(0), mixed(1), mixed(2), 1] : crowd); pen.lineCap = 'round';
    for (const wide of widths) if (wide) {
      pen.lineWidth = Math.max(thick, wide * one); pen.beginPath();
      for (let s = 0; s < frame.springs; s++) if (girths[s] === wide) { const a = home + PLACE * frame.a[s]!, b = home + PLACE * frame.b[s]!; pen.moveTo(x(state[a]!), y(state[a + 1]!)); pen.lineTo(x(state[b]!), y(state[b + 1]!)); }
      pen.stroke();
    }
  };
  /** One creature in full. Its far legs lie behind its body, and a muscle lights up as it pulls or pushes, and swells as it shortens. */
  const star = (frame: Frame, state: Float32Array, hide: Hide) => {
    const over = shown(frame, state, 0);
    const skin = skinOf(frame), P = frame.points, long = frame.length * one, xs = frame.x.map((_, p) => x(state[PLACE * p]!)), ys = frame.y.map((_, p) => y(state[PLACE * p + 1]!)), high = Math.min(...ys), shapes = shapesOf(skin, { x: (p) => xs[p]!, y: (p) => ys[p]!, one });
    const body = pen.createLinearGradient(0, high, 0, high + 0.8 * long), skins = veil(canvas), tones = { body, shade: css(hide.far), dark: css(hide.dark), light: css(hide.light) }; body.addColorStop(0, css(hide.top)); body.addColorStop(1, css(hide.body));
    const [far, tail, trunk, near] = [shapes.far, shapes.tail, shapes.trunk, shapes.near].map((d) => new Path2D(d)) as [Path2D, Path2D, Path2D, Path2D], parts = shapes.parts.map((p) => ({ ...p, path: new Path2D(p.d) })), fill = (path: Path2D, tone: Tone) => { skins.fillStyle = tones[tone]; skins.fill(path); if (tone === 'light') { skins.strokeStyle = tones.shade; skins.lineWidth = 0.008 * long; skins.stroke(path); } };
    // What the simulation has, and nothing else: straight bones from joint to joint, and muscles that pull straight from where they hold to where they hold. A muscle lights up as it pulls or pushes, and swells as it shortens.
    const bones = (far: boolean) => {
      const line = (a: number, b: number, wide: number) => { pen.lineWidth = wide * long; pen.beginPath(); pen.moveTo(xs[a]!, ys[a]!); pen.lineTo(xs[b]!, ys[b]!); pen.stroke(); }, side = skin.frame.filter((s) => s.far === far), dim = over * (far ? 0.5 : 1);
      pen.strokeStyle = css(hide.bone); for (const { a, b, muscle, limb } of side) if (muscle < 0) { pen.globalAlpha = dim * (limb ? 1 : 0.7); line(a, b, limb ? 0.02 : 0.011); }
      pen.strokeStyle = css(hide.muscle); for (const { a, b, muscle } of side) if (muscle >= 0) { const pull = state[PLACE * P + muscle]!; pen.globalAlpha = dim * (0.65 + 0.35 * Math.abs(pull)); line(a, b, 0.022 * (1 - 0.4 * pull)); }
      // A joint that bends is a large dot, and a point that only holds the trunk together a small one.
      const bends = new Set(skin.frame.flatMap(({ a, b, limb }) => (limb ? [a, b] : [])));
      pen.globalAlpha = dim; for (let p = 0; p < P; p++) if (p > frame.twin[p]! === far) { pen.beginPath(); pen.arc(xs[p]!, ys[p]!, (bends.has(p) || skin.soft ? 0.022 : 0.013) * long, 0, 7); pen.fillStyle = css(hide.bone); pen.fill(); }
      pen.globalAlpha = 1;
    };
    // The hide is painted by itself and laid on as a whole, so that it can be sheer without showing its limbs inside its body.
    for (const { where, tone, path } of parts) if (where === 'behind') fill(path, tone);
    fill(far, 'shade'); fill(tail, 'body'); fill(trunk, 'body');
    if (skin.plump) { skins.strokeStyle = body; skins.lineWidth = 2 * skin.plump * one; skins.stroke(trunk); }
    for (const { where, tone, path } of parts) if (where === 'on') fill(path, tone);
    fill(near, 'body'); for (const { where, tone, path } of parts) if (where === 'over') fill(path, tone);
    // The floor shines. What it mirrors is upside down under the feet, and ice mirrors more. The shadow lies under the body, and it shrinks as the body leaves the floor.
    const left = Math.min(...xs), wide = Math.max(...xs) - left, middle = left + wide / 2, { ground, at, up } = under(floor, Math.floor(((middle - width / 2) / one + view.x - start) / cell)), low = y(ground.height[at]! + up) + ink.line / 2, { kind } = ground.floor;
    if (kind === 'flat' || kind === 'ice') { pen.save(); pen.translate(0, 2 * low); pen.scale(1, -1); pen.globalAlpha = kind === 'ice' ? 0.2 : 0.08; pen.drawImage(skins.canvas, 0, 0); pen.restore(); const [r, g, b] = kind === 'ice' ? ink.ice : ink.floor, deep = pen.createLinearGradient(0, low, 0, low + 0.62 * (height - low)); deep.addColorStop(0, css([r, g, b, 0])); deep.addColorStop(1, css([r, g, b, 1])); pen.globalAlpha = 1; pen.fillStyle = deep; pen.fillRect(0, low, width, height - low); }
    pen.globalAlpha = 1; pen.fillStyle = css(hide.shadow); pen.beginPath(); pen.ellipse(middle, low, (0.5 * wide + 0.03 * long) * Math.max(0.4, 1 - Math.max(0, low - Math.max(...ys)) / long), 0.022 * long, 0, 0, 7); pen.fill();
    pen.globalAlpha = hide.sheer * over; pen.drawImage(skins.canvas, 0, 0); bones(true); bones(false); if (shapes.eye) { pen.fillStyle = tones.light; pen.beginPath(); pen.arc(shapes.eye.x, shapes.eye.y, 1.25 * shapes.eye.size, 0, 7); pen.fill(); pen.fillStyle = tones.dark; pen.beginPath(); pen.arc(shapes.eye.x + 0.2 * shapes.eye.size, shapes.eye.y, 0.75 * shapes.eye.size, 0, 7); pen.fill(); }
  };
  return { pen, x, y, crowd, star };
}

/** One creature in full, on its floor, with what stands in its way. */
export function drawPlainly(canvas: HTMLCanvasElement, frame: Frame, one: Float32Array, view: View, ink: RoomInk, floor: Track, course: Course | null): void {
  const { pen, x, y, star } = lay(canvas, floor, view, ink);
  // A hurdle grows out of the floor. A bar hangs down from above, and nobody gets over it.
  pen.fillStyle = css(ink.floor); pen.strokeStyle = css(ink.edge); pen.lineWidth = ink.line;
  for (const { kind, front, back } of course?.things ?? []) {
    pen.beginPath(); if (kind === 'bar') pen.rect(x(front), -ink.line, x(back) - x(front), y(course!.under) + ink.line); else [[front - cell, 0], [front, course!.up], [back, course!.up], [back + cell, 0]].forEach(([at, up]) => pen.lineTo(x(at!), y(up!) + ink.line / 2));
    pen.fill(); pen.stroke();
  }
  star(frame, one, ink.mine);
}
/** A swarm on its floor, where there is no GPU to draw it. */
export function drawSwarm(canvas: HTMLCanvasElement, frame: Frame, state: Float32Array, view: View, ink: Ink, floor: Track): void {
  const { crowd } = lay(canvas, floor, view, ink);
  for (let i = state.length / stride(frame) - 1; i >= 0; i--) crowd(frame, state, i, ink);
}

/** One or two creatures with their names over them. The first is the visitor's, and it is drawn last and darker. */
export function drawRacers(canvas: HTMLCanvasElement, ground: Ground, lanes: readonly Lane[], names: readonly string[], view: View, ink: RoomInk, sharp: number): void {
  const { pen, x, y, star } = lay(canvas, ground, view, { ...ink, line: ink.line * sharp });
  for (let i = lanes.length - 1; i >= 0; i--) {
    const { frame, state } = lanes[i]!, high = Math.max(...frame.x.map((_, p) => state[p * PLACE + 1]!)), middle = frame.x.reduce((sum, _, p) => sum + state[p * PLACE]!, 0) / frame.points;
    star(frame, state, i ? ink.house : ink.mine);
    pen.fillStyle = ink.words; pen.font = `600 ${NAME.size * sharp}px ${ink.font}`; pen.textAlign = 'center';
    // The two names stand on two lines, so that neither covers the other while the racers are side by side.
    pen.fillText(names[i]!, x(middle), y(high) - (i ? NAME.house : NAME.mine) * sharp);
  }
}
