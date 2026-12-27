/** Draws with the browser's own pen: the creature before Play, a race, and every frame where there is no WebGPU. */
import type { Frame } from '../core/body.ts';
import { STRETCH, type Ground, type Track } from '../core/ground.ts';
import type { Lane } from '../core/race.ts';
import { MARK, marksAt, PLACE, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import type { Colour, Ink, View } from '../gpu/field.ts';
import { NAME, type RoomInk } from './look.ts';

const css = ([r, g, b, a]: Colour) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${a})`;
const { start, cell, cells } = SPEC.floor;

/** The cell of the floor that lies `i` cells from its start, and how much higher it lies there. A floor is flat past both ends, and a track has no ends. */
function under(floor: Ground | Track, i: number): { ground: Ground; at: number; up: number } {
  if (!('climb' in floor)) return { ground: floor, at: Math.min(cells - 1, Math.max(0, i)), up: 0 };
  const { from, long } = STRETCH, turn = Math.floor((i - from) / long);
  return { ground: floor.ground, at: i - turn * long, up: turn * floor.climb };
}

/** Clears the canvas and lays the floor, if there is one to lay. Returns the pen, and where a place in the world lies on the canvas. */
function lay(canvas: HTMLCanvasElement, floor: Ground | Track | null, view: View, ink: Pick<Ink, 'floor' | 'edge' | 'ice' | 'line' | 'pale'>) {
  const pen = canvas.getContext('2d')!, { width, height } = canvas, one = width / view.wide, x = (at: number) => width / 2 + (at - view.x) * one, y = (at: number) => height / 2 - (at - view.y) * one;
  pen.clearRect(0, 0, width, height); pen.lineCap = pen.lineJoin = 'round';
  if (floor) {
    const first = Math.floor((view.x - view.wide / 2 - start) / cell), row = Array.from({ length: Math.ceil(view.wide / cell) + 2 }, (_, k) => { const { ground, at, up } = under(floor, first + k), high = ground.height[at]! + up; return { left: x(start + (first + k) * cell), right: x(start + (first + k + 1) * cell), high: y(high), then: y(high + ground.rise[at]!), icy: ground.slide[at]! > 0.5 }; });
    for (const icy of [false, true]) {
      pen.fillStyle = css(icy ? ink.ice : ink.floor); pen.beginPath();
      for (const c of row) if (c.icy === icy) { pen.moveTo(c.left, height); pen.lineTo(c.left, c.high); pen.lineTo(c.right, c.then); pen.lineTo(c.right, height); }
      pen.fill();
    }
    pen.strokeStyle = css(ink.edge); pen.lineWidth = ink.line; pen.beginPath();
    for (const c of row) { pen.lineTo(c.left, c.high + ink.line / 2); pen.lineTo(c.right, c.then + ink.line / 2); }
    pen.stroke();
  }
  /** A creature whose run is over is drawn paler. */
  const fade = (frame: Frame, state: Float32Array, home: number) => { pen.globalAlpha = state[home + marksAt(frame) + MARK.over] ? ink.pale : 1; };
  const crowd = (frame: Frame, state: Float32Array, creature: number, [right, up]: readonly [number, number], colour: Colour, thick: number) => {
    const home = creature * stride(frame); fade(frame, state, home);
    pen.strokeStyle = css(colour); pen.lineWidth = thick; pen.beginPath();
    for (let s = 0; s < frame.springs; s++) { const a = home + PLACE * frame.a[s]!, b = home + PLACE * frame.b[s]!; pen.moveTo(x(state[a]! + right), y(state[a + 1]! + up)); pen.lineTo(x(state[b]! + right), y(state[b + 1]! + up)); }
    pen.stroke();
  };
  /** One creature in full. A muscle swells as it shortens. */
  const star = (frame: Frame, state: Float32Array, { muscle, bone, thick }: { muscle: Colour; bone: Colour; thick: number }) => {
    const slack = PLACE * frame.points, [strong, plain] = [css(muscle), css(bone)];
    fade(frame, state, 0);
    for (let s = 0; s < frame.springs; s++) {
      const a = PLACE * frame.a[s]!, b = PLACE * frame.b[s]!, m = frame.muscle[s]!;
      pen.strokeStyle = m < 0 ? plain : strong; pen.lineWidth = thick * (m < 0 ? 0.5 : 1 - 0.45 * state[slack + m]!);
      pen.beginPath(); pen.moveTo(x(state[a]!), y(state[a + 1]!)); pen.lineTo(x(state[b]!), y(state[b + 1]!)); pen.stroke();
    }
    pen.fillStyle = plain; pen.beginPath();
    for (let p = 0, o = 0; p < frame.points; p++, o += PLACE) { pen.moveTo(x(state[o]!), y(state[o + 1]!)); pen.arc(x(state[o]!), y(state[o + 1]!), thick * 0.8, 0, 7); }
    pen.fill(); pen.globalAlpha = 1;
  };
  return { pen, x, y, crowd, star };
}

/** The one creature that is drawn in full. The floor, and a crowd that stands `shift` away from where it started, are drawn under it, unless the GPU has done that on a canvas of its own. */
export function drawPlainly(canvas: HTMLCanvasElement, frame: Frame, one: Float32Array, view: View, ink: Ink, floor: Track | null, swarm?: { state: Float32Array; shift: readonly [number, number] }): void {
  const { crowd, star } = lay(canvas, floor, view, ink);
  if (swarm) for (let i = swarm.state.length / stride(frame) - 1; i >= 0; i--) crowd(frame, swarm.state, i, swarm.shift, ink.crowd, ink.thick);
  star(frame, one, { ...ink, thick: ink.thickStar });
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
