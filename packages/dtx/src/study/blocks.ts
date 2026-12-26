/**
 * What studies are built from. A block is told one number a bar and gives one back, in the same time however long the chart is.
 * With `keep` false it answers for a bar that is still forming and remembers nothing, so the last bar can be asked about again
 * at every trade. A number that is not there yet is NaN. It goes through a block without being counted.
 */
export type Block = (x: number, keep: boolean) => number;

/** The last `n` numbers, the oldest first, once there are so many. */
export function over(n: number, make: (x: Float64Array) => number): Block {
  const kept = new Float64Array(n), part = new Float64Array(n);
  let count = 0;
  return (x, keep) => {
    if (x !== x) return NaN;
    const at = count % n, had = kept[at]!, full = count >= n - 1;
    kept[at] = x;
    if (full) { part.set(kept.subarray(at + 1)); part.set(kept.subarray(0, at + 1), n - at - 1); }
    if (keep) count++; else kept[at] = had;
    return full ? make(part) : NaN;
  };
}
const total = (x: Float64Array) => { let s = 0; for (const v of x) s += v; return s; };
export const sum = (n: number): Block => over(n, total);
export const mean = (n: number): Block => over(n, (x) => total(x) / n);
export const highest = (n: number): Block => over(n, (x) => Math.max(...x));
export const lowest = (n: number): Block => over(n, (x) => Math.min(...x));
/** How far numbers stand from their mean, as the root of the mean square. `free` is 1 for a sample and 0 for all there is. */
export const spread = (n: number, free: 0 | 1 = 0): Block => over(n, (x) => { const m = total(x) / n; let s = 0; for (const v of x) s += (v - m) ** 2; return Math.sqrt(s / (n - free)); });
/** The mean distance from the mean. */
export const stray = (n: number): Block => over(n, (x) => { const m = total(x) / n; let s = 0; for (const v of x) s += Math.abs(v - m); return s / n; });
/** The newest counts for the most, and the oldest for the least. */
export const weighted = (n: number): Block => over(n, (x) => { let s = 0; for (let i = 0; i < n; i++) s += x[i]! * (i + 1); return s / (n * (n + 1) / 2); });
/** Bars since the highest or the lowest, and of two that are equal the later one. */
export const since = (n: number, better: (a: number, b: number) => boolean): Block => over(n, (x) => { let at = 0; for (let i = 1; i < n; i++) if (!better(x[at]!, x[i]!)) at = i; return n - 1 - at; });
/** The number `n` bars ago. */
export const ago = (n: number): Block => over(n + 1, (x) => x[0]!);

/** A mean that forgets slowly. It begins at the plain mean of its first `n`. */
export function fading(n: number, share: number): Block {
  let count = 0, at = 0;
  return (x, keep) => {
    if (x !== x) return NaN;
    const next = count < n ? at + x / n : at + share * (x - at);
    if (keep) { at = next; count++; return count < n ? NaN : next; }
    return count + 1 < n ? NaN : next;
  };
}
export const ema = (n: number): Block => fading(n, 2 / (n + 1));
/** Wilder's own average, which most of the older studies use. */
export const wilder = (n: number): Block => fading(n, 1 / n);
