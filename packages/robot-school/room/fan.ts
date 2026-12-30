/** Draws what the policy is weighing: every candidate at every step of its refinement, and the one that it takes. */
import { LOOKS, type Plan } from '../core/feast/run.ts';
import { SPEC } from '../core/spec.ts';
import { INK, LOOK } from './look.ts';

const { plans, outputs } = SPEC.policy;
/** A line through the fingertip and a plan's sixteen targets, eased round each. */
function line(pen: CanvasRenderingContext2D, x: number, y: number, at: (j: number) => number, from = 0, to: number = plans): void {
  const px = (k: number) => (k < 0 ? x : at(2 * k)), py = (k: number) => (k < 0 ? y : at(2 * k + 1));
  pen.beginPath(); pen.moveTo(px(from - 1), py(from - 1));
  for (let k = from; k < to - 1; k++) pen.quadraticCurveTo(px(k), py(k), (px(k) + px(k + 1)) / 2, (py(k) + py(k + 1)) / 2);
  pen.lineTo(px(to - 1), py(to - 1)); pen.stroke();
}

export type Place = readonly [number, number];
export interface Shown { plan: Plan; origin: Place; look: { plan: Plan; origin: Place }; steps: number; carries: number; formed: number; since: number }
/** `plan` is the one that is followed now, and `look` the last one that was shown with all the others beside it. `formed` runs from the first noise at 0 to the finished plans at 1. `since` is how many moves have been shown since that look. */
export function drawFan(pen: CanvasRenderingContext2D, { plan: { moves }, origin: [px, py], look: { plan: { fan }, origin: [x, y] }, steps, carries, formed, since }: Shown, thicker = 1): void {
  const done = formed >= 1, fade = done ? Math.max(0, 1 - since / LOOK.fan.fades) : 1;
  pen.lineCap = pen.lineJoin = 'round';
  if (fan && fade > 0) {
    const many = fan.length / outputs / (steps + 1), at = Math.min(steps, formed * steps), low = Math.min(steps - 1, Math.floor(at)), part = at - low;
    pen.strokeStyle = INK.others; pen.lineWidth = LOOK.fan.thin * thicker; pen.globalAlpha = LOOK.fan.faint * fade;
    for (let c = 1; c < many; c++) { const a = (low * many + c) * outputs, b = a + many * outputs; line(pen, x, y, (j) => fan[a + j]! + (fan[b + j]! - fan[a + j]!) * part); }
    if (!done) { pen.strokeStyle = INK.taken; pen.globalAlpha = LOOK.fan.faint + (1 - LOOK.fan.faint) * formed * formed; const a = low * many * outputs, b = a + many * outputs; line(pen, x, y, (j) => fan[a + j]! + (fan[b + j]! - fan[a + j]!) * part); }
  }
  if (done || !fan) {
    // Its next few moves are solid, and the rest of the plan is dashed. It plans again before it gets there.
    const next = Math.max(LOOKS, carries);
    pen.globalAlpha = fan ? 1 : formed; pen.strokeStyle = INK.taken; pen.lineWidth = LOOK.fan.thick * thicker;
    line(pen, px, py, (j) => moves[j]!, 0, next);
    if (next < plans) { pen.globalAlpha *= 0.6; pen.lineWidth = LOOK.fan.thin * thicker; pen.setLineDash(LOOK.dash as unknown as number[]); line(pen, px, py, (j) => moves[j]!, next, plans); pen.setLineDash([]); }
  }
  pen.globalAlpha = 1;
}
