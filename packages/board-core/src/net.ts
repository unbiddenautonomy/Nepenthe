/**
 * The backgammon player's judgement: 197 inputs, 40 hidden units, one output, the chance that the side to move wins.
 * It runs in whole numbers with a lookup table, so every device ranks the plays the same way.
 */
import { left, Plays, type Board } from './backgammon.ts';

export const INPUTS = 197, HIDDEN = 40, SIZE = INPUTS * HIDDEN + HIDDEN + 1;
/** Inputs are kept as thirtieths, which makes every one of them whole. */
const UNIT = 30, ONE = 32767, STEPS = 4096, REACH = 8;

/** Fills the inputs that are not zero, for the side to move, and returns how many there are. `at` and `x` need 80 places. */
export function inputs(b: Board, from: number, side: number, at: Int32Array, x: Int32Array) {
  let n = 0;
  for (let s = 0; s < 2; s++) {
    const o = s * 98, base = from + (s ? 25 - side * 25 : side * 25);
    let on = 0;
    for (let i = 0; i < 24; i++) {
      const c = b[base + i]!;
      if (!c) continue;
      on += c;
      at[n] = o + i * 4; x[n++] = UNIT;
      if (c > 1) { at[n] = o + i * 4 + 1; x[n++] = UNIT; }
      if (c > 2) { at[n] = o + i * 4 + 2; x[n++] = UNIT; }
      if (c > 3) { at[n] = o + i * 4 + 3; x[n++] = (c - 3) * (UNIT / 2); }
    }
    const bar = b[base + 24]!;
    on += bar;
    if (bar) { at[n] = o + 96; x[n++] = bar * (UNIT / 2); }
    if (on < 15) { at[n] = o + 97; x[n++] = (15 - on) * (UNIT / 15); }
  }
  at[n] = 196; x[n++] = UNIT;
  return n;
}

/** e to the x from plain arithmetic, because devices differ in the last digit of their own. */
export function exp(x: number) {
  let term = 1, sum = 1;
  const y = x / 1024;
  for (let i = 1; i < 12; i++) { term = (term * y) / i; sum += term; }
  for (let i = 0; i < 10; i++) sum *= sum;
  return sum;
}
export const squash = (x: number) => 1 / (1 + exp(-x));
const TABLE = Int32Array.from({ length: STEPS + 1 }, (_, i) => Math.floor(squash((i / STEPS) * 2 * REACH - REACH) * ONE + 0.5));
/** The same table for ordinary fractions, so the training program learns with the curve the page uses. */
export const curve = (x: number) => (x <= -REACH ? 0 : x >= REACH ? 1 : TABLE[Math.floor(((x + REACH) * STEPS) / (2 * REACH))]! / ONE);

/** A trained network as 16-bit whole numbers: 7,921 weights, then the scale they were stored at. */
export type Net = { hidden: Int16Array; out: Int16Array; hiddenScale: number; outScale: number };
export function pack(w: ArrayLike<number>): Uint8Array {
  const scale = (from: number, to: number) => { let top = 0; for (let i = from; i < to; i++) top = Math.max(top, Math.abs(w[i]!)); return Math.floor(ONE / top); };
  const a = scale(0, INPUTS * HIDDEN), b = scale(INPUTS * HIDDEN, SIZE), bytes = new DataView(new ArrayBuffer(SIZE * 2 + 8));
  for (let i = 0; i < SIZE; i++) bytes.setInt16(i * 2, Math.round(w[i]! * (i < INPUTS * HIDDEN ? a : b)), true);
  bytes.setUint32(SIZE * 2, a, true); bytes.setUint32(SIZE * 2 + 4, b, true);
  return new Uint8Array(bytes.buffer);
}
export function unpack(bytes: Uint8Array): Net {
  if (bytes.byteLength !== SIZE * 2 + 8) throw new Error('this is not a saved network');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), all = Int16Array.from({ length: SIZE }, (_, i) => v.getInt16(i * 2, true));
  return { hidden: all.slice(0, INPUTS * HIDDEN), out: all.slice(INPUTS * HIDDEN), hiddenScale: v.getUint32(SIZE * 2, true), outScale: v.getUint32(SIZE * 2 + 4, true) };
}

const at = new Int32Array(80), x = new Int32Array(80), sums = new Int32Array(HIDDEN);
/** The raw output for the side to move. Bigger is better, and it orders plays exactly as the chance does. */
export function judge(net: Net, b: Board, from: number, side: number) {
  const n = inputs(b, from, side, at, x), w = net.hidden;
  sums.fill(0);
  for (let k = 0; k < n; k++) { const row = at[k]! * HIDDEN, v = x[k]!; for (let j = 0; j < HIDDEN; j++) sums[j]! += v * w[row + j]!; }
  const span = REACH * UNIT * net.hiddenScale;
  let out = net.out[HIDDEN]! * ONE;
  for (let j = 0; j < HIDDEN; j++) { const s = sums[j]!; out += net.out[j]! * (s <= -span ? 0 : s >= span ? ONE : TABLE[Math.floor(((s + span) * STEPS) / (2 * span))]!); }
  return out;
}
/** The raw output as a chance from 0 to 1. */
export const chance = (net: Net, raw: number) => squash(raw / (net.outScale * ONE));

const plays = new Plays();
export type Ranked = { play: number; chance: number };
/** Every play for a roll, best first, each with the chance of winning after it. */
export function rank(net: Net, b: Board, side: number, x1: number, x2: number): Ranked[] {
  const n = plays.list(b, side, x1, x2), raw: [number, number][] = [];
  for (let i = 0; i < n; i++) raw.push([i, wins(plays.boards, i, side) ? -Infinity : judge(net, plays.boards, i * 50, side ^ 1)]);
  return raw.sort((p, q) => p[1] - q[1] || p[0] - q[0]).map(([play, r]) => ({ play, chance: r === -Infinity ? 1 : 1 - chance(net, r) }));
}
function wins(boards: Int8Array, i: number, side: number) { return left(boards.subarray(i * 50, i * 50 + 50), side) === 0; }
/** The best play alone, without sorting the rest. */
export function choose(net: Net, b: Board, side: number, x1: number, x2: number, out = plays) {
  const n = out.list(b, side, x1, x2);
  let best = 0, low = Infinity;
  for (let i = 0; i < n; i++) {
    if (wins(out.boards, i, side)) return i;
    const v = judge(net, out.boards, i * 50, side ^ 1);
    if (v < low) { low = v; best = i; }
  }
  return best;
}
/** The chance of winning before the dice are thrown: the average over all 21 rolls, each played as well as it can be. */
export function beforeRoll(net: Net, b: Board, side: number) {
  let sum = 0;
  for (let p = 1; p <= 6; p++) for (let q = p; q <= 6; q++) sum += rank(net, b, side, p, q)[0]!.chance * (p === q ? 1 : 2);
  return sum / 36;
}
