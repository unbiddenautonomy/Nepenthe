/** What counts as in place on a big table, and how much of it is done. */
import { SPOON } from '../shapes.ts';
import { FEAST, KINDS } from './spec.ts';
import { match } from './match.ts';
import { HEAD, kindOf, outlineAt, PART, thingAt, type Table } from './world.ts';

const DONE = KINDS.map((k) => FEAST[k].done), A_SPOON = KINDS.indexOf('spoon') + 1;
const length = (x: number, y: number) => Math.sqrt(x * x + y * y);
/** How far a thing is from an outline: between the middles, and for a spoon the further of its two ends. */
export function farFrom(w: Table, i: number, j: number): number {
  const t = thingAt(i), o = outlineAt(w, j), dx = w[t + PART.x]! - w[o + 1]!, dy = w[t + PART.y]! - w[o + 2]!;
  if (w[t] !== A_SPOON) return length(dx, dy);
  const h = SPOON.end, dc = h * (w[t + PART.cos]! - w[o + 3]!), ds = h * (w[t + PART.sin]! - w[o + 4]!);
  return Math.max(length(dx + dc, dy + ds), length(dx - dc, dy - ds));
}
/** Whether a thing still has to be pushed to its outline: 0 when it can be left alone, 2 when it cannot, and 1 when it is fairly close and the fingertip, this far from it, is still beside it. */
export function leftToDo(w: Table, i: number, j: number, beside: number): 0 | 1 | 2 {
  const [close, fair] = FEAST.enough[kindOf(w, i)], off = farFrom(w, i, j);
  return off > fair ? 2 : off > close && beside <= FEAST.enough.beside ? 1 : 0;
}
/** Whether each outline has what belongs in it, by outline. */
export function filled(w: Table, belongs = match(w)): Uint8Array {
  const done = new Uint8Array(w[HEAD.outlines]!);
  belongs.forEach((j, i) => { if (j >= 0 && farFrom(w, i, j) <= DONE[w[thingAt(i)]! - 1]!) done[j] = 1; });
  return done;
}
export const inPlace = (w: Table): number => filled(w).reduce((sum, one) => sum + one, 0);
/** Counts the moves in a row that everything which can be put in place has been there. Called once after every move. */
export function count(w: Table): void { const belongs = match(w); w[HEAD.held] = filled(w, belongs).reduce((sum, one) => sum + one, 0) === belongs.reduce((sum, j) => sum + (j >= 0 ? 1 : 0), 0) ? w[HEAD.held]! + 1 : 0; }
/** Nothing is left to do: a tumbler that tipped cannot be put in place, and the rest is. */
export const settled = (w: Table): boolean => w[HEAD.held]! >= FEAST.hold;
export const succeeded = (w: Table): boolean => settled(w) && inPlace(w) === w[HEAD.outlines];
export const tipped = (w: Table): number => { let n = 0; for (let i = 0; i < w[HEAD.things]!; i++) if (w[thingAt(i)]! > 0 && w[thingAt(i) + PART.tipped] === 1) n++; return n; };
