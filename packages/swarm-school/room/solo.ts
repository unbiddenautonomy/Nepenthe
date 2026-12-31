/** One creature of the generation on screen, followed alone: which one was meant, and how hard each of its muscles pulls while it walks. */
import type { Frame } from '../core/body.ts';
import { GAIT } from '../core/gait.ts';
import { PLACE, stride } from '../core/sim.ts';
import { TRACE } from './look.ts';

/** How far a place is from a line between two others. */
export function awayFrom(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - along * dx, y - ay - along * dy);
}
/** The creature whose body is nearest to a place in the world, or null if none is within reach. */
export function nearest(frame: Frame, state: Float32Array, x: number, y: number, reach: number): number | null {
  const long = stride(frame); let best: number | null = null, least = reach;
  for (let home = 0; home < state.length; home += long) for (let s = 0; s < frame.springs; s++) {
    const a = home + PLACE * frame.a[s]!, b = home + PLACE * frame.b[s]!, away = awayFrom(x, y, state[a]!, state[a + 1]!, state[b]!, state[b + 1]!);
    if (away < least) { least = away; best = home / long; }
  }
  return best;
}
/** A creature's place in the swarm by distance, counted from 1, and the one behind it. The first two are the same champion, so the second is passed over. */
export function placeOf(scores: Float32Array, creature: number): { place: number; of: number; next: number } {
  const order = [...scores.keys()].filter((i) => i !== 1).sort((a, b) => scores[b]! - scores[a]! || a - b), at = order.indexOf(creature === 1 ? 0 : creature);
  return { place: at + 1, of: order.length, next: order[(at + 1) % order.length]! };
}

/** A small line for each muscle, over the last four seconds. */
export class Traces {
  #canvas: HTMLCanvasElement; #muscles = 0; #seen: { step: number; pulls: Float32Array }[] = [];
  constructor(canvas: HTMLCanvasElement) { this.#canvas = canvas; }
  begin(muscles: number): void { this.#muscles = muscles; this.#seen = []; this.draw(); }
  /** `pulls` runs from -1, shortened, to 1, stretched. A step before the last one is the start of another walk. */
  add(step: number, pulls: Float32Array): void {
    const last = this.#seen.at(-1)?.step ?? -1;
    if (step === last) return;
    if (step < last) this.#seen = [];
    this.#seen.push({ step, pulls }); this.draw();
  }
  draw(): void {
    const canvas = this.#canvas, sharp = Math.min(2, devicePixelRatio), wide = canvas.clientWidth, columns = Math.max(3, Math.floor(wide / TRACE.wide)), rows = Math.ceil(this.#muscles / columns), high = rows * TRACE.high;
    if (!wide || !rows) return;
    if (canvas.style.height !== `${high}px`) canvas.style.height = `${high}px`;
    if (canvas.width !== Math.round(wide * sharp) || canvas.height !== Math.round(high * sharp)) { canvas.width = Math.round(wide * sharp); canvas.height = Math.round(high * sharp); }
    const pen = canvas.getContext('2d')!, { color } = getComputedStyle(canvas), cell = wide / columns, long = cell - TRACE.gap, tall = TRACE.high / 2 - 3;
    pen.setTransform(sharp, 0, 0, sharp, 0, 0); pen.clearRect(0, 0, wide, high); pen.strokeStyle = color; pen.lineJoin = 'round';
    for (let m = 0; m < this.#muscles; m++) {
      const left = (m % columns) * cell, middle = (Math.floor(m / columns) + 0.5) * TRACE.high;
      pen.globalAlpha = 0.25; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(left, middle); pen.lineTo(left + long, middle); pen.stroke();
      pen.globalAlpha = 1; pen.lineWidth = 1.75; pen.beginPath();
      for (const { step, pulls } of this.#seen) pen.lineTo(left + (step / GAIT.seen) * long, middle + pulls[m]! * tall);
      pen.stroke();
    }
  }
}
