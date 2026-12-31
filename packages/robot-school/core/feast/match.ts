/**
 * Which thing belongs in which outline. Any thali may go to any thali's outline, so for each kind the things are shared
 * out over the outlines in the cheapest way there is. The cost of a way is the root of its length: it is better to leave
 * what is nearly in place alone and to carry one thing far than to shift two things halfway. As pushing a thing toward
 * its outline only ever makes that way cheaper, the sharing does not change its mind for no reason.
 */
import { KINDS } from './spec.ts';
import { HEAD, outlineAt, PART, thingAt, type Table } from './world.ts';

function straight(w: Table, i: number, j: number): number { const t = thingAt(i), o = outlineAt(w, j), dx = w[t + PART.x]! - w[o + 1]!, dy = w[t + PART.y]! - w[o + 2]!; return Math.sqrt(dx * dx + dy * dy); }
/** For each thing the number of its outline, or -1 when there is none for it. A tumbler that is tipped belongs nowhere until somebody stands it up. */
export function match(w: Table, far: (i: number, j: number) => number = (i, j) => straight(w, i, j)): Int8Array {
  const n = w[HEAD.things]!, m = w[HEAD.outlines]!, belongs = new Int8Array(n).fill(-1);
  for (let kind = 1; kind <= KINDS.length; kind++) {
    const things: number[] = [], places: number[] = [];
    for (let i = 0; i < n; i++) if (w[thingAt(i)] === kind && w[thingAt(i) + PART.tipped] === 0) things.push(i);
    for (let j = 0; j < m; j++) if (w[outlineAt(w, j)] === kind) places.push(j);
    if (!things.length || !places.length) continue;
    const swap = things.length > places.length, few = swap ? places : things, lots = swap ? things : places, best = cheapest(few.length, lots.length, (a, b) => Math.sqrt(swap ? far(lots[b]!, few[a]!) : far(few[a]!, lots[b]!)));
    best.forEach((b, a) => { if (swap) belongs[lots[b]!] = few[a]!; else belongs[few[a]!] = lots[b]!; });
  }
  return belongs;
}

/** The cheapest way to give each of `rows` one of `columns`, by the Hungarian method with shortest ways (Jonker and Volgenant, 1987). Rows are never more than columns. */
function cheapest(rows: number, columns: number, cost: (row: number, column: number) => number): number[] {
  const u = new Float64Array(rows + 1), v = new Float64Array(columns + 1), owner = new Int32Array(columns + 1), way = new Int32Array(columns + 1), table = new Float64Array(rows * columns);
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) table[r * columns + c] = cost(r, c);
  for (let r = 1; r <= rows; r++) {
    const least = new Float64Array(columns + 1).fill(Infinity), used = new Uint8Array(columns + 1);
    let at = 0; owner[0] = r;
    do {
      used[at] = 1;
      const row = owner[at]!; let delta = Infinity, next = 0;
      for (let c = 1; c <= columns; c++) if (!used[c]) {
        const now = table[(row - 1) * columns + c - 1]! - u[row]! - v[c]!;
        if (now < least[c]!) { least[c] = now; way[c] = at; }
        if (least[c]! < delta) { delta = least[c]!; next = c; }
      }
      for (let c = 0; c <= columns; c++) if (used[c]) { u[owner[c]!]! += delta; v[c]! -= delta; } else least[c]! -= delta;
      at = next;
    } while (owner[at] !== 0);
    while (at) { const before = way[at]!; owner[at] = owner[before]!; at = before; }
  }
  const answer = new Array<number>(rows).fill(-1);
  for (let c = 1; c <= columns; c++) if (owner[c]! > 0) answer[owner[c]! - 1] = c - 1;
  return answer;
}
