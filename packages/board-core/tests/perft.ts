type Counted = { generate(out: Int32Array, at: number, takesOnly: boolean): number; make(move: number): boolean; unmake(): void };
/** Counts every line of moves to a depth, by playing them. */
export function perft(pos: Counted, depth: number, buf = new Int32Array(256 * 16)): number {
  const at = depth * 256, end = pos.generate(buf, at, false);
  let n = 0;
  for (let i = at; i < end; i++) if (pos.make(buf[i]!)) { n += depth === 1 ? 1 : perft(pos, depth - 1, buf); pos.unmake(); }
  return n;
}
