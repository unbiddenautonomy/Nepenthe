/** Draws what the policy is weighing: every candidate at every step of its refinement, and the one that it takes. */
import type { Plan } from '../core/episode.ts';
import { SPEC } from '../core/spec.ts';
import { LOOK } from './look.ts';

const { plans, outputs } = SPEC.policy;
/** A line through the fingertip and a plan's sixteen targets, eased round each. */
function line(pen: CanvasRenderingContext2D, x: number, y: number, at: (j: number) => number, from = 0, to: number = plans): void {
  const px = (k: number) => (k < 0 ? x : at(2 * k)), py = (k: number) => (k < 0 ? y : at(2 * k + 1));
  pen.beginPath(); pen.moveTo(px(from - 1), py(from - 1));
  for (let k = from; k < to - 1; k++) pen.quadraticCurveTo(px(k), py(k), (px(k) + px(k + 1)) / 2, (py(k) + py(k + 1)) / 2);
  pen.lineTo(px(to - 1), py(to - 1)); pen.stroke();
}

export interface Shown { plan: Plan; steps: number; carries: number; formed: number; carried: number; x: number; y: number }
/** `formed` runs from the first noise at 0 to the finished plans at 1. `carried` is how many moves have been shown since. */
export function drawFan(pen: CanvasRenderingContext2D, { plan, steps, carries, formed, carried, x, y }: Shown): void {
  const { fan, moves } = plan, done = formed >= 1, fade = done ? Math.max(0, 1 - carried / LOOK.fan.fades) : 1;
  pen.lineCap = pen.lineJoin = 'round';
  if (fan && fade > 0) {
    const many = fan.length / outputs / (steps + 1), at = Math.min(steps, formed * steps), low = Math.min(steps - 1, Math.floor(at)), part = at - low;
    pen.strokeStyle = LOOK.fan.others; pen.lineWidth = LOOK.fan.thin; pen.globalAlpha = LOOK.fan.faint * fade;
    for (let c = 1; c < many; c++) { const a = (low * many + c) * outputs, b = a + many * outputs; line(pen, x, y, (j) => fan[a + j]! + (fan[b + j]! - fan[a + j]!) * part); }
    if (!done) { pen.strokeStyle = LOOK.fan.taken; pen.globalAlpha = LOOK.fan.faint + (1 - LOOK.fan.faint) * formed * formed; const a = low * many * outputs, b = a + many * outputs; line(pen, x, y, (j) => fan[a + j]! + (fan[b + j]! - fan[a + j]!) * part); }
  }
  if (done || !fan) {
    // The part it will carry out is solid, and the rest of the plan is dashed: it will have planned again by then.
    pen.globalAlpha = fan ? 1 : formed; pen.strokeStyle = LOOK.fan.taken; pen.lineWidth = LOOK.fan.thick;
    line(pen, x, y, (j) => moves[j]!, 0, carries);
    if (carries < plans) { pen.globalAlpha *= 0.6; pen.lineWidth = LOOK.fan.thin; pen.setLineDash(LOOK.dash as unknown as number[]); line(pen, x, y, (j) => moves[j]!, carries, plans); pen.setLineDash([]); }
  }
  pen.globalAlpha = 1;
}
