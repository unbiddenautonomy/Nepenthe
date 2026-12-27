/** Draws with the browser's own pen: the creature before Play, a race, and every frame where there is no WebGPU. */
import type { Frame } from '../core/body.ts';
import type { Ground } from '../core/ground.ts';
import type { Lane } from '../core/race.ts';
import { MARK, marksAt, PLACE, rest, stateSize, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import type { Colour, Ink, View } from '../gpu/field.ts';
import { NAME, type RoomInk } from './look.ts';

const css = ([r, g, b, a]: Colour) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${a})`;
const { start, cell, cells } = SPEC.floor;

export const atRest = (frame: Frame): Float32Array => { const state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0); return state; };

/** Clears the canvas and lays the floor. Returns the pen, and where a place in the world lies on the canvas. */
function lay(canvas: HTMLCanvasElement, ground: Ground, view: View, ink: Pick<Ink, 'floor' | 'edge' | 'ice' | 'line' | 'pale'>) {
  const pen = canvas.getContext('2d')!, { width, height } = canvas, one = width / view.wide, x = (at: number) => width / 2 + (at - view.x) * one, y = (at: number) => height / 2 - (at - view.y) * one;
  pen.clearRect(0, 0, width, height);
  const from = Math.max(0, Math.floor((view.x - view.wide / 2 - start) / cell)), to = Math.min(cells - 1, Math.ceil((view.x + view.wide / 2 - start) / cell));
  for (const icy of [false, true]) {
    pen.fillStyle = css(icy ? ink.ice : ink.floor); pen.beginPath();
    for (let i = from; i <= to; i++) {
      if (ground.slide[i]! > 0.5 !== icy) continue;
      const left = i === 0 ? Math.min(0, x(start)) : x(start + i * cell), right = i === cells - 1 ? Math.max(width, x(start + cells * cell)) : x(start + (i + 1) * cell);
      pen.moveTo(left, height); pen.lineTo(left, y(ground.height[i]!)); pen.lineTo(right, y(ground.height[i]! + ground.rise[i]!)); pen.lineTo(right, height);
    }
    pen.fill();
  }
  pen.lineCap = pen.lineJoin = 'round'; pen.strokeStyle = css(ink.edge); pen.lineWidth = ink.line; pen.beginPath();
  for (let i = from; i <= to; i++) { const high = ground.height[i]!, down = ink.line / 2; pen.lineTo(i === 0 ? Math.min(0, x(start)) : x(start + i * cell), y(high) + down); pen.lineTo(i === cells - 1 ? Math.max(width, x(start + cells * cell)) : x(start + (i + 1) * cell), y(high + ground.rise[i]!) + down); }
  pen.stroke();
  /** A creature whose run is over is drawn paler. */
  const fade = (frame: Frame, state: Float32Array, home: number) => { pen.globalAlpha = state[home + marksAt(frame) + MARK.over] ? ink.pale : 1; };
  const crowd = (frame: Frame, state: Float32Array, creature: number, colour: Colour, thick: number) => {
    const home = creature * stride(frame); fade(frame, state, home);
    pen.strokeStyle = css(colour); pen.lineWidth = thick; pen.beginPath();
    for (let s = 0; s < frame.springs; s++) { const a = home + PLACE * frame.a[s]!, b = home + PLACE * frame.b[s]!; pen.moveTo(x(state[a]!), y(state[a + 1]!)); pen.lineTo(x(state[b]!), y(state[b + 1]!)); }
    pen.stroke();
  };
  /** One creature in full. A muscle swells as it shortens, as the shader draws it too. */
  const star = (frame: Frame, state: Float32Array, creature: number, { muscle, bone, thick }: { muscle: Colour; bone: Colour; thick: number }) => {
    const home = creature * stride(frame), slack = home + PLACE * frame.points, [strong, plain] = [css(muscle), css(bone)];
    fade(frame, state, home);
    for (let s = 0; s < frame.springs; s++) {
      const a = home + PLACE * frame.a[s]!, b = home + PLACE * frame.b[s]!, m = frame.muscle[s]!;
      pen.strokeStyle = m < 0 ? plain : strong; pen.lineWidth = thick * (m < 0 ? 0.5 : 1 - 0.45 * state[slack + m]!);
      pen.beginPath(); pen.moveTo(x(state[a]!), y(state[a + 1]!)); pen.lineTo(x(state[b]!), y(state[b + 1]!)); pen.stroke();
    }
    pen.fillStyle = plain; pen.beginPath();
    for (let p = 0, o = home; p < frame.points; p++, o += PLACE) { pen.moveTo(x(state[o]!), y(state[o + 1]!)); pen.arc(x(state[o]!), y(state[o + 1]!), thick * 0.8, 0, 7); }
    pen.fill(); pen.globalAlpha = 1;
  };
  return { pen, x, y, crowd, star };
}

/** The crowd, and over it the one creature that is drawn in full. */
export function drawPlainly(canvas: HTMLCanvasElement, frame: Frame, ground: Ground, state: Float32Array, one: number, view: View, ink: Ink): void {
  const { crowd, star } = lay(canvas, ground, view, ink);
  for (let i = state.length / stride(frame) - 1; i >= 0; i--) if (i !== one) crowd(frame, state, i, ink.crowd, ink.thick);
  star(frame, state, one, { ...ink, thick: ink.thickStar });
}

/** One or two creatures with their names over them. The first is the visitor's, and it is drawn last and thicker. */
export function drawRacers(canvas: HTMLCanvasElement, ground: Ground, lanes: readonly Lane[], names: readonly string[], view: View, ink: RoomInk, sharp: number): void {
  const { pen, x, y, star } = lay(canvas, ground, view, { ...ink, line: ink.line * sharp });
  for (let i = lanes.length - 1; i >= 0; i--) {
    const { frame, state } = lanes[i]!, high = Math.max(...frame.x.map((_, p) => state[p * PLACE + 1]!)), middle = frame.x.reduce((sum, _, p) => sum + state[p * PLACE]!, 0) / frame.points;
    star(frame, state, 0, i ? { muscle: ink.rival, bone: ink.rival, thick: ink.thickRival * sharp } : { ...ink, thick: ink.thickStar * sharp });
    pen.fillStyle = ink.words; pen.font = `600 ${NAME.size * sharp}px ${ink.font}`; pen.textAlign = 'center';
    // The two names stand on two lines, so that neither covers the other while the racers are side by side.
    pen.fillText(names[i]!, x(middle), y(high) - (i ? NAME.house : NAME.mine) * sharp);
  }
}
