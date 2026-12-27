/**
 * Three ways to learn, small enough to run while a visitor waits: a straight line, boosted trees and a neural network. Each is
 * told `x`, one column for each input, and learns `y`, by how much the weather models will miss. It learns from some rows and
 * then speaks for all of them. NaN is what is missing.
 *
 * They are written as steps, so that a page that may not use a second thread can still breathe between them.
 */
export type Learner = 'line' | 'trees' | 'net';
export interface Lesson { x: readonly Float64Array[]; /** Which inputs are names and not amounts, such as a city's number. */ names: readonly boolean[]; y: Float64Array; from: Int32Array; random: () => number }
/** Says how far it has come, from 0 to 1, and at the end what it makes of every row. */
export type Steps = Generator<number, Float64Array, undefined>;

const shuffle = (a: Int32Array, random: () => number, many = a.length): void => { for (let i = 0; i < many; i++) { const j = i + Math.floor(random() * (a.length - i)), x = a[i]!; a[i] = a[j]!; a[j] = x; } };

/** The inputs side by side, each in its own usual size and 0 where it is missing. A name becomes one column for each value it has. */
function plain({ x, names, from }: Lesson): Float32Array[] {
  return x.flatMap((column, k) => {
    if (names[k]) { const most = column.reduce((m, v) => Math.max(m, v), 0); return Array.from({ length: most + 1 }, (_, value) => Float32Array.from(column, (v) => Number(v === value))); }
    let sum = 0, squares = 0, many = 0;
    for (const i of from) { const v = column[i]!; if (!Number.isNaN(v)) { sum += v; squares += v * v; many++; } }
    const middle = many ? sum / many : 0, size = Math.sqrt(Math.max(many ? squares / many - middle ** 2 : 0, 0)) || 1;
    return [Float32Array.from(column, (v) => (Number.isNaN(v) ? 0 : Math.max(-6, Math.min(6, (v - middle) / size))))];
  });
}

// --- A straight line ------------------------------------------------------------------------------------------------------
const HOLD = 10;
/** Least squares, with a little held against large weights. */
export function* line(lesson: Lesson): Steps {
  const { y, from } = lesson, x = plain(lesson), wide = x.length + 1, a = Array.from({ length: wide }, () => new Float64Array(wide + 1)), one = new Float64Array(wide + 1);
  let done = 0;
  for (const i of from) {
    one[0] = 1; for (let k = 1; k < wide; k++) one[k] = x[k - 1]![i]!; one[wide] = y[i]!;
    for (let k = 0; k < wide; k++) { const v = one[k]!; if (v) { const row = a[k]!; for (let j = k; j <= wide; j++) row[j]! += v * one[j]!; } }
    if (++done % 5000 === 0) yield done / from.length;
  }
  for (let k = 0; k < wide; k++) { if (k) a[k]![k]! += HOLD; for (let j = 0; j < k; j++) a[k]![j] = a[j]![k]!; }
  for (let k = 0; k < wide; k++) for (let row = 0; row < wide; row++) if (row !== k) { const by = a[row]![k]! / a[k]![k]!; if (by) for (let j = k; j <= wide; j++) a[row]![j]! -= by * a[k]![j]!; }
  const out = new Float64Array(y.length).fill(a[0]![wide]! / a[0]![0]!);
  x.forEach((column, k) => { const weight = a[k + 1]![wide]! / a[k + 1]![k + 1]!; for (let i = 0; i < out.length; i++) out[i]! += weight * column[i]!; });
  return out;
}

// --- Boosted trees ----------------------------------------------------------------------------------------------------------
const BINS = 64, TREES = 160, ENDS = 24, PACE = 0.06, FEWEST = 40, SHARE = 0.8, WHOLE = 1e-9;
/** Each value as the number of its bin. Bins hold about the same number of rows. The first one is for what is missing. */
function binned({ x, from }: Lesson): Uint8Array[] {
  return x.map((column) => {
    const step = Math.max(1, Math.floor(from.length / 4000)), some: number[] = [];
    for (let k = 0; k < from.length; k += step) { const v = column[from[k]!]!; if (!Number.isNaN(v)) some.push(v); }
    const sorted = Float64Array.from(some).sort(), edges: number[] = [];
    for (let b = 1; b < BINS - 1; b++) { const v = sorted[Math.floor((b * sorted.length) / (BINS - 1))]; if (v !== undefined && v > (edges.at(-1) ?? sorted[0]!)) edges.push(v); }
    return Uint8Array.from(column, (v) => { if (Number.isNaN(v)) return 0; let low = 0, high = edges.length; while (low < high) { const mid = (low + high) >> 1; if (v >= edges[mid]!) low = mid + 1; else high = mid; } return low + 1; });
  });
}

/** The rows whose value is in a bin up to `bin`, and the others. */
function part(rows: Int32Array, column: Uint8Array, bin: number): [Int32Array, Int32Array] {
  const out = new Int32Array(rows.length);
  let low = 0, high = rows.length;
  for (const i of rows) if (column[i]! <= bin) out[low++] = i; else out[--high] = i;
  return [out.subarray(0, low), out.subarray(low)];
}

interface Node { rows: Int32Array; sums: Float64Array; best: { gain: number; input: number; bin: number }; at: number }
/** Each tree is told only whether a row is still too warm or too cold, and each of its ends then moves by the middle of what is left there. So a few wild readings do not pull it about. */
export function* trees(lesson: Lesson): Steps {
  const { y, from, random } = lesson, x = binned(lesson), wide = x.length, out = new Float64Array(y.length), side = new Float64Array(y.length), pool = Int32Array.from(from), order = Int32Array.from({ length: wide }, (_, k) => k), cell = BINS * 2, spots = new Uint16Array(y.length * wide);
  // Where each row's value of each input is counted, one row after another, so that a row's inputs are read together.
  x.forEach((column, k) => { for (let i = 0; i < column.length; i++) spots[i * wide + k] = k * cell + column[i]! * 2; });
  const middle = (rows: Int32Array): number => { const left = new Float64Array(rows.length); for (let k = 0; k < rows.length; k++) left[k] = y[rows[k]!]! - out[rows[k]!]!; left.sort(); return left.length ? (left[(left.length - 1) >> 1]! + left[left.length >> 1]!) / 2 : 0; };
  out.fill(middle(from));
  for (let round = 0; round < TREES; round++) {
    shuffle(pool, random, Math.floor(from.length * SHARE)); shuffle(order, random);
    const rows = pool.slice(0, Math.floor(from.length * SHARE)), inputs = order.slice(0, Math.max(1, Math.ceil(wide * SHARE)));
    for (const i of rows) side[i] = Math.sign(y[i]! - out[i]!);
    const count = (of: Int32Array): Float64Array => { const sums = new Float64Array(wide * cell); for (let r = 0; r < of.length; r++) { const i = of[r]!, start = i * wide, push = side[i]!; for (let j = 0; j < inputs.length; j++) { const b = spots[start + inputs[j]!]!; sums[b]! += push; sums[b + 1]! += 1; } } return sums; };
    const search = (sums: Float64Array): Node['best'] => {
      const best = { gain: WHOLE, input: -1, bin: 0 };
      let all = 0, many = 0;
      for (let b = 0; b < BINS; b++) { all += sums[inputs[0]! * cell + b * 2]!; many += sums[inputs[0]! * cell + b * 2 + 1]!; }
      const before = (all * all) / many;
      for (const k of inputs) { let sum = 0, n = 0; for (let b = 0; b < BINS - 1; b++) { sum += sums[k * cell + b * 2]!; n += sums[k * cell + b * 2 + 1]!; if (n < FEWEST) continue; if (many - n < FEWEST) break; const gain = (sum * sum) / n + (all - sum) ** 2 / (many - n) - before; if (gain > best.gain) { best.gain = gain; best.input = k; best.bin = b; } } }
      return best;
    };
    // Forks: the input, the last bin that goes left, and where each side leads. An end is written as −1, −2 and so on.
    const input: number[] = [], limit: number[] = [], left: number[] = [], right: number[] = [], whole = count(rows), ends: Node[] = [{ rows, sums: whole, best: search(whole), at: -1 }], came: ([number, 0 | 1] | null)[] = [null];
    while (ends.length < ENDS) {
      let pick = 0; for (let e = 1; e < ends.length; e++) if (ends[e]!.best.gain > ends[pick]!.best.gain) pick = e;
      const node = ends[pick]!, { input: k, bin } = node.best;
      if (k < 0) break;
      const column = x[k]!, [low, high] = part(node.rows, column, bin), few = low.length < high.length ? low : high, fewer = count(few), rest = node.sums.map((v, j) => v - fewer[j]!), fork = input.length;
      const [lowSums, highSums] = few === low ? [fewer, rest] : [rest, fewer];
      input.push(k); limit.push(bin); left.push(-pick - 1); right.push(-ends.length - 1);
      const from2 = came[pick]; if (from2) (from2[1] ? right : left)[from2[0]] = fork;
      came[pick] = [fork, 0]; came.push([fork, 1]);
      ends[pick] = { rows: low, sums: lowSums, best: search(lowSums), at: pick }; ends.push({ rows: high, sums: highSums, best: search(highSums), at: ends.length });
    }
    const moves = Float64Array.from(ends, (e) => PACE * middle(e.rows)), ask = Int32Array.from(input), most = Int32Array.from(input, (k, f) => k * cell + limit[f]! * 2), lead = Int32Array.from(input.flatMap((_, f) => [left[f]!, right[f]!]));
    if (!ask.length) break;
    for (let i = 0, start = 0; i < out.length; i++, start += wide) { let at = 0; do at = lead[at * 2 + Number(spots[start + ask[at]!]! > most[at]!)]!; while (at >= 0); out[i]! += moves[-at - 1]!; }
    if (round % 8 === 7) yield (round + 1) / TREES;
  }
  return out;
}

// --- A neural network ---------------------------------------------------------------------------------------------------------
const HIDDEN = 24, ROUNDS = 14, BATCH = 128, SPEED = 0.004, FADE = 1e-4, SOFT = 0.5;
/** One hidden layer of 24. It learns a few rows at a time, a little less from each round to the next. */
export function* net(lesson: Lesson): Steps {
  const { y, from, random } = lesson, columns = plain(lesson), wide = columns.length, rows = y.length, x = new Float32Array(rows * wide);
  columns.forEach((c, k) => { for (let i = 0; i < rows; i++) x[i * wide + k] = c[i]!; });
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()), make = (size: number, scale: number) => Float64Array.from({ length: size }, () => normal() * scale);
  // All weights in one row: into the hidden layer, its constants, out of it, and the last constant.
  const into = wide * HIDDEN, size = into + HIDDEN * 2 + 1, w = make(size, 1 / Math.sqrt(wide)), g = new Float64Array(size), slow = new Float64Array(size), square = new Float64Array(size), hidden = new Float64Array(HIDDEN), pool = Int32Array.from(from);
  w.fill(0, into, into + HIDDEN); w[size - 1] = 0;
  const say = (i: number): number => { let sum = w[size - 1]!; for (let h = 0; h < HIDDEN; h++) { let a = w[into + h]!; for (let k = 0, p = h * wide, q = i * wide; k < wide; k++) a += w[p + k]! * x[q + k]!; hidden[h] = Math.tanh(a); sum += w[into + HIDDEN + h]! * hidden[h]!; } return sum; };
  let step = 0;
  const steps = Math.ceil(from.length / BATCH) * ROUNDS;
  for (let round = 0; round < ROUNDS; round++) {
    shuffle(pool, random);
    for (let start = 0; start < pool.length; start += BATCH) {
      const end = Math.min(start + BATCH, pool.length);
      g.fill(0);
      for (let r = start; r < end; r++) {
        const i = pool[r]!, off = say(i) - y[i]!, push = Math.max(-1, Math.min(1, off / SOFT)) / (end - start);
        g[size - 1]! += push;
        for (let h = 0; h < HIDDEN; h++) { const v = hidden[h]!; g[into + HIDDEN + h]! += push * v; const back = push * w[into + HIDDEN + h]! * (1 - v * v); g[into + h]! += back; for (let k = 0, p = h * wide, q = i * wide; k < wide; k++) g[p + k]! += back * x[q + k]!; }
      }
      step++;
      const speed = (SPEED * (1 + Math.cos((Math.PI * step) / steps))) / 2, one = 1 - 0.9 ** step, two = 1 - 0.999 ** step;
      for (let k = 0; k < size; k++) { slow[k] = 0.9 * slow[k]! + 0.1 * g[k]!; square[k] = 0.999 * square[k]! + 0.001 * g[k]! ** 2; w[k]! -= speed * (slow[k]! / one / (Math.sqrt(square[k]! / two) + 1e-8) + FADE * w[k]!); }
      if (step % 24 === 0) yield step / steps;
    }
  }
  return Float64Array.from({ length: rows }, (_, i) => say(i));
}

export const LEARN: Record<Learner, (lesson: Lesson) => Steps> = { line, trees, net };
