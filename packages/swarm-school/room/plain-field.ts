/** Draws a swarm with the browser's own pen: the creature before Play, and every frame where there is no WebGPU. */
import type { Frame } from '../core/body.ts';
import type { Ground } from '../core/ground.ts';
import { rest, stateSize, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import type { Colour, Ink, View } from '../gpu/field.ts';

const css = ([r, g, b, a]: Colour) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${a})`;
const { start, cell, cells } = SPEC.floor;

export const atRest = (frame: Frame): Float32Array => { const state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0); return state; };

export function drawPlainly(canvas: HTMLCanvasElement, frame: Frame, ground: Ground, state: Float32Array, view: View, ink: Ink): void {
  const pen = canvas.getContext('2d')!, { width, height } = canvas, one = width / view.wide, x = (at: number) => width / 2 + (at - view.x) * one, y = (at: number) => height / 2 - (at - view.y) * one, wide = stride(frame), creatures = state.length / wide;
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
  const line = (creature: number) => { const home = creature * wide; for (let s = 0; s < frame.springs; s++) { const a = home + 4 * frame.a[s]!, b = home + 4 * frame.b[s]!; pen.moveTo(x(state[a]!), y(state[a + 1]!)); pen.lineTo(x(state[b]!), y(state[b + 1]!)); } };
  pen.strokeStyle = css(ink.crowd); pen.lineWidth = ink.thick;
  for (let i = creatures - 1; i > 1; i--) { pen.beginPath(); line(i); pen.stroke(); }
  // Creatures 0 and 1 are both the champion.
  pen.strokeStyle = css(ink.champion); pen.lineWidth = ink.thickChampion; pen.beginPath(); line(0); pen.stroke();
}
