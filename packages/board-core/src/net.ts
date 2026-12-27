/**
 * The backgammon player's judgement: 197 inputs, a layer of hidden units, one output, the chance that the side to move wins.
 * Its three younger selves have 40 hidden units, and the next has more. The strongest is also told what eyes.ts sees.
 * It runs in whole numbers with a lookup table, so every device ranks the plays the same way.
 */
import { BAR, Plays, type Board } from './backgammon.ts';
import { see, SEEN } from './eyes.ts';

export const INPUTS = 197, HIDDEN = 40, SIZE = INPUTS * HIDDEN + HIDDEN + 1;
/** The stops on the dial, in games of practice, and how many rolls each looks ahead. */
export const PRACTICE = [100, 10_000, 300_000, 2_000_000, 5_000_000], AHEAD = [0, 0, 0, 1, 2];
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

/** A trained network as 16-bit whole numbers: its weights, then the scales they were stored at. One with eyes has more inputs. */
export type Net = { hidden: Int16Array; out: Int16Array; hiddenScale: number; outScale: number; eyes: boolean };
export function pack(w: ArrayLike<number>): Uint8Array {
  const scale = (from: number, to: number) => { let top = 0; for (let i = from; i < to; i++) top = Math.max(top, Math.abs(w[i]!)); return Math.floor(ONE / top); };
  const a = scale(0, INPUTS * HIDDEN), b = scale(INPUTS * HIDDEN, SIZE), bytes = new DataView(new ArrayBuffer(SIZE * 2 + 8));
  for (let i = 0; i < SIZE; i++) bytes.setInt16(i * 2, Math.round(w[i]! * (i < INPUTS * HIDDEN ? a : b)), true);
  bytes.setUint32(SIZE * 2, a, true); bytes.setUint32(SIZE * 2 + 4, b, true);
  return new Uint8Array(bytes.buffer);
}
export function unpack(bytes: Uint8Array): Net {
  const size = (bytes.byteLength - 8) / 2, wide = [INPUTS, INPUTS + SEEN].find((n) => size > 1 && Number.isInteger((size - 1) / (n + 1)));
  if (!wide) throw new Error('this is not a saved network');
  const units = (size - 1) / (wide + 1), v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), all = Int16Array.from({ length: size }, (_, i) => v.getInt16(i * 2, true));
  return { hidden: all.slice(0, wide * units), out: all.slice(wide * units), hiddenScale: v.getUint32(size * 2, true), outScale: v.getUint32(size * 2 + 4, true), eyes: wide > INPUTS };
}

// The inputs that count for one position: which they are, how much of each, and how many.
const at = new Int32Array(128), x = new Int32Array(128);
let n = 0;
const seen = new Int32Array(SEEN), sums = new Int32Array(256), base = new Int32Array(256), nothing = new Int32Array(256);
const put = (input: number, amount: number) => { at[n] = input; x[n++] = amount; };
function look(net: Net, b: Board, from: number, side: number) {
  if (!net.eyes) return;
  see(b, from, side, seen);
  for (let k = 0; k < SEEN; k++) if (seen[k]) put(INPUTS + k, seen[k]!);
}
/** Adds the inputs' weights to the sums in `from`. Four inputs at a time takes half as long as one by one. */
function add(to: Int32Array, from: Int32Array, net: Net) {
  const units = net.out.length - 1, w = net.hidden;
  while (n & 3 || !n) put(0, 0);
  for (let k = 0; k < n; k += 4) {
    const p = at[k]! * units, q = at[k + 1]! * units, r = at[k + 2]! * units, s = at[k + 3]! * units, a = x[k]!, b = x[k + 1]!, c = x[k + 2]!, d = x[k + 3]!;
    for (let j = 0; j < units; j++) to[j] = (from[j]! + a * w[p + j]! + b * w[q + j]! + c * w[r + j]! + d * w[s + j]!) | 0;
    from = to;
  }
}
/** Runs the sums through the curve and adds up what the units say. */
function finish(net: Net) {
  const units = net.out.length - 1, span = REACH * UNIT * net.hiddenScale;
  let out = net.out[units]! * ONE;
  for (let j = 0; j < units; j++) { const s = sums[j]!; out += net.out[j]! * (s <= -span ? 0 : s >= span ? ONE : TABLE[Math.floor(((s + span) * STEPS) / (2 * span))]!); }
  return out;
}
/** The raw output for the side to move. Bigger is better, and it orders plays exactly as the chance does. */
export function judge(net: Net, b: Board, from: number, side: number) {
  n = inputs(b, from, side, at, x);
  look(net, b, from, side);
  add(sums, nothing, net);
  return finish(net);
}
/** Keeps the sums of a board, so that the boards one play away from it can be judged by what differs. */
function start(net: Net, b: Board, side: number) { n = inputs(b, 0, side, at, x); add(base, nothing, net); }
/** The raw output for a board one play away from `before`, which `start` has seen. */
function judgeNear(net: Net, before: Board, b: Board, from: number, side: number) {
  n = 0;
  for (let s = 0; s < 2; s++) {
    const o = s * 98, places = s ? 25 - side * 25 : side * 25;
    let gone = 0;
    for (let i = 0; i < 25; i++) {
      const c = before[places + i]!, d = b[from + places + i]!;
      if (c === d) continue;
      gone += c - d;
      if (i === BAR) { put(o + 96, (d - c) * (UNIT / 2)); continue; }
      for (let k = 0; k < 3; k++) if (c > k !== d > k) put(o + i * 4 + k, d > k ? UNIT : -UNIT);
      const more = Math.max(0, d - 3) - Math.max(0, c - 3);
      if (more) put(o + i * 4 + 3, more * (UNIT / 2));
    }
    if (gone) put(o + 97, gone * (UNIT / 15));
  }
  // What the eyes see is not kept in the sums, because nearly all of it changes with any play.
  look(net, b, from, side);
  add(sums, base, net);
  return finish(net);
}
/** The raw output as a chance from 0 to 1. */
export const chance = (net: Net, raw: number) => squash(raw / (net.outScale * ONE));

const plays = new Plays();
export type Ranked = { play: number; chance: number };
/** Every play for a roll, best first, each with the chance of winning after it. */
export function rank(net: Net, b: Board, side: number, x1: number, x2: number): Ranked[] {
  const count = plays.list(b, side, x1, x2), raw: [number, number][] = [];
  start(net, b, side ^ 1);
  for (let i = 0; i < count; i++) raw.push([i, wins(plays.boards, i, side) ? -Infinity : judgeNear(net, b, plays.boards, i * 50, side ^ 1)]);
  return raw.sort((p, q) => p[1] - q[1] || p[0] - q[0]).map(([play, r]) => ({ play, chance: r === -Infinity ? 1 : 1 - chance(net, r) }));
}
function wins(boards: Int8Array, i: number, side: number) { for (let k = i * 50 + side * 25, end = k + 25; k < end; k++) if (boards[k]) return false; return true; }
/** The raw output that the last choice leaves the other side. */
let theirs = 0;
/** The best play alone, without sorting the rest. */
export function choose(net: Net, b: Board, side: number, x1: number, x2: number, out: Plays) {
  const count = out.list(b, side, x1, x2);
  start(net, b, side ^ 1);
  let best = 0;
  theirs = Infinity;
  for (let i = 0; i < count; i++) {
    if (wins(out.boards, i, side)) { theirs = -Infinity; return i; }
    const v = judgeNear(net, b, out.boards, i * 50, side ^ 1);
    if (v < theirs) { theirs = v; best = i; }
  }
  return best;
}
const deeper = [new Plays(), new Plays()];
/**
 * The chance of winning before the dice are thrown: the average over all 21 rolls, each played as well as it can be.
 * With `more`, the other side's 21 rolls are then thrown as well, and so on.
 */
export function beforeRoll(net: Net, b: Board, side: number, more = 0): number {
  const list = deeper[more]!;
  let sum = 0;
  for (let p = 1; p <= 6; p++) for (let q = p; q <= 6; q++) {
    const i = choose(net, b, side, p, q, list), won = theirs === -Infinity;
    sum += (won ? 1 : 1 - (more ? beforeRoll(net, list.boards.slice(i * 50, i * 50 + 50), side ^ 1, more - 1) : chance(net, theirs))) * (p === q ? 1 : 2);
  }
  return sum / 36;
}
/** How many plays are looked at again, and how close to the best they have to be, for each roll of look-ahead. */
const AGAIN = [{ plays: 6, within: 1 }, { plays: 3, within: 0.03 }];
/** What a stop on the dial thinks of a roll, best first. The two most practised ones look ahead before they settle on a play. */
export function ponder(stop: number, net: Net, b: Board, side: number, x1: number, x2: number): Ranked[] {
  let list = rank(net, b, side, x1, x2);
  if (!AHEAD[stop] || list.length === 1 || list[0]!.chance === 1) return list;
  plays.list(b, side, x1, x2);
  const after = list.slice(0, AGAIN[0]!.plays).map(({ play }) => ({ play, board: plays.boards.slice(play * 50, play * 50 + 50) }));
  for (let more = 0; more < AHEAD[stop]!; more++) {
    const { plays: most, within } = AGAIN[more]!, close = list.filter((r, i) => i < most && list[0]!.chance - r.chance <= within);
    if (more && close.length === 1) break;
    const again = close.map(({ play }) => ({ play, chance: 1 - beforeRoll(net, after.find((a) => a.play === play)!.board, side ^ 1, more) }));
    again.sort((p, q) => q.chance - p.chance || p.play - q.play);
    // The rest were judged less carefully, so none of them is shown as better than one that was looked at again.
    list = [...again, ...list.slice(close.length).map((r) => ({ ...r, chance: Math.min(r.chance, again.at(-1)!.chance) }))];
  }
  return list;
}
