/** Draws with the browser's own pen: the creature before Play, a race, and every frame where there is no WebGPU. */
import type { Frame } from '../core/body.ts';
import type { Ground } from '../core/ground.ts';
import type { Lane } from '../core/race.ts';
import { PLACE, rest, stateSize, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import type { Colour, Ink, View } from '../gpu/field.ts';
import { NAME, type Theme } from './placeholders.ts';

const css = ([r, g, b, a]: Colour) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${a})`;
const { start, cell, cells } = SPEC.floor;

export const atRest = (frame: Frame): Float32Array => { const state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0); return state; };

/** Clears the canvas and lays the floor. Returns the pen, and where a place in the world lies on the canvas. */
function lay(canvas: HTMLCanvasElement, ground: Ground, view: View, ink: Pick<Ink, 'floor' | 'ice'>) {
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
  pen.lineCap = 'round';
  const draw = (frame: Frame, state: Float32Array, creature: number, colour: Colour, thick: number) => {
    const home = creature * stride(frame);
    pen.strokeStyle = css(colour); pen.lineWidth = thick; pen.beginPath();
    for (let s = 0; s < frame.springs; s++) { const a = home + PLACE * frame.a[s]!, b = home + PLACE * frame.b[s]!; pen.moveTo(x(state[a]!), y(state[a + 1]!)); pen.lineTo(x(state[b]!), y(state[b + 1]!)); }
    pen.stroke();
  };
  return { pen, x, y, draw };
}

export function drawPlainly(canvas: HTMLCanvasElement, frame: Frame, ground: Ground, state: Float32Array, view: View, ink: Ink): void {
  const { draw } = lay(canvas, ground, view, ink);
  for (let i = state.length / stride(frame) - 1; i > 1; i--) draw(frame, state, i, ink.crowd, ink.thick);
  // Creatures 0 and 1 are both the champion.
  draw(frame, state, 0, ink.champion, ink.thickChampion);
}

/** One or two creatures with their names over them. The first is the visitor's, and it is drawn last and thicker. */
export function drawRacers(canvas: HTMLCanvasElement, ground: Ground, lanes: readonly Lane[], names: readonly string[], view: View, { ink, text }: Theme, sharp: number): void {
  const { pen, x, y, draw } = lay(canvas, ground, view, ink);
  for (let i = lanes.length - 1; i >= 0; i--) {
    const { frame, state } = lanes[i]!, high = Math.max(...frame.x.map((_, p) => state[p * PLACE + 1]!)), middle = frame.x.reduce((sum, _, p) => sum + state[p * PLACE]!, 0) / frame.points;
    draw(frame, state, 0, i ? ink.rival : ink.champion, (i ? ink.thickRival : ink.thickChampion) * sharp);
    pen.fillStyle = text; pen.font = `${NAME.size * sharp}px system-ui, sans-serif`; pen.textAlign = 'center';
    // The two names stand on two lines, so that neither covers the other while the racers are side by side.
    pen.fillText(names[i]!, x(middle), y(high) - (i ? NAME.house : NAME.mine) * sharp);
  }
}
