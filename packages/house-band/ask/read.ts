/**
 * The model behind "Ask the band", run by hand in plain arithmetic. It was trained by ask/train/train.py, which also
 * says what each piece is for. It reads one request in a few thousandths of a second and needs nothing but this file
 * and the numbers.
 */
import { ACTIONS, ASKED_VOICES, DIALS, DIAL_WAYS, SIZES, tempoIn, VOICE_WAYS, wordsOf, type Answer, type Move, type Target, type Way } from './moves.ts';

type Numbers = Float32Array<ArrayBuffer>;
interface Table { shape: number[]; at: Numbers }
/** Surer than this and it is done. Less sure than that but above the other, and it is offered as a guess. */
export const SURE = 0.5, MAYBE = 0.08;
/** When part of a request is beyond the band, it takes this much to act on the rest. Chosen on ask/data/tuning.txt. */
const CLEAR = 0.95;
/** The places of these in the list of pieces: the start of a request, its end, a piece nobody knows, and any number. */
const START = 1, END = 2, STRANGE = 3, NUMBER = 4;

const softmax = (x: Numbers): Numbers => { const top = Math.max(...x), e = x.map((v) => Math.exp(v - top)), sum = e.reduce((a, b) => a + b, 0); return e.map((v) => v / sum); };
/** The smooth bend between the two halves of a layer: x times the share of a bell curve that lies below x. */
function bend(x: number): number {
  const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z), rest = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z);
  return x * (x < 0 ? rest / 2 : 1 - rest / 2);
}

export class Reader {
  private readonly tables = new Map<string, Table>(); private readonly pieces = new Map<string, number>();
  private readonly wide: number; private readonly heads: number; private readonly layers: number; private readonly longest: number;

  /** The file is a line of JSON that says what follows, and then the numbers: one byte each, with a scale for each row. */
  constructor(file: ArrayBuffer) {
    const bytes = new Uint8Array(file), end = bytes.indexOf(10), head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))) as { wide: number; heads: number; layers: number; longest: number; pieces: string; tables: [string, number[]][] };
    ({ wide: this.wide, heads: this.heads, layers: this.layers, longest: this.longest } = head);
    head.pieces.split(' ').forEach((p, i) => this.pieces.set(p, i));
    let at = end + 1;
    for (const [name, shape] of head.tables) {
      const size = shape.at(-1)!, rows = shape.reduce((a, b) => a * b, 1) / size, scales = new Float32Array(file.slice(at, at + rows * 4)), whole = new Float32Array(rows * size);
      at += rows * 4;
      const small = new Int8Array(file, at, rows * size);
      for (let r = 0; r < rows; r++) for (let i = 0; i < size; i++) whole[r * size + i] = small[r * size + i]! * scales[r]!;
      at += rows * size; this.tables.set(name, { shape, at: whole });
    }
  }
  private table(name: string): Table { const t = this.tables.get(name); if (!t) throw new Error(`The model has no ${name}.`); return t; }
  private row(name: string, i: number): Numbers { const { shape, at } = this.table(name), n = shape.at(-1)!; return at.subarray(i * n, (i + 1) * n); }
  /** A weighing of `x` by each row of a table, with that row's own offset added. */
  private weigh(name: string, x: Numbers): Numbers {
    const { shape: [rows, size], at } = this.table(`${name}.weight`), extra = this.table(`${name}.bias`).at, out = new Float32Array(rows!);
    for (let r = 0; r < rows!; r++) { let sum = extra[r]!; for (let i = 0; i < size!; i++) sum += at[r * size! + i]! * x[i]!; out[r] = sum; }
    return out;
  }
  private level(name: string, x: Numbers): Numbers {
    const mean = x.reduce((a, b) => a + b, 0) / x.length, spread = Math.sqrt(x.reduce((a, b) => a + (b - mean) ** 2, 0) / x.length + 1e-12), w = this.table(`${name}.weight`).at, b = this.table(`${name}.bias`).at;
    return x.map((v, i) => ((v - mean) / spread) * w[i]! + b[i]!);
  }

  /** A word as the pieces the model knows, the longest first. A word it has never met still comes in, by its parts. */
  private cut(word: string): number[] {
    if (/^\d/.test(word)) return [NUMBER];
    const out: number[] = [];
    for (let i = 0; i < word.length;) {
      let j = word.length;
      while (j > i && !this.pieces.has((i ? '##' : '') + word.slice(i, j))) j--;
      if (j === i) return out.length ? out : [STRANGE];
      out.push(this.pieces.get((i ? '##' : '') + word.slice(i, j))!); i = j;
    }
    return out;
  }
  /** Every piece looks at every other, and takes something from the ones that matter to it. */
  private look(name: string, xs: Numbers[]): Numbers[] {
    const { wide, heads } = this, part = wide / heads, asks = xs.map((x) => this.weigh(`${name}.q`, x)), keys = xs.map((x) => this.weigh(`${name}.k`, x)), values = xs.map((x) => this.weigh(`${name}.v`, x));
    return xs.map((x, i) => {
      const taken = new Float32Array(wide), ask = asks[i]!;
      for (let h = 0; h < heads; h++) {
        const near = softmax(new Float32Array(keys.map((key) => { let s = 0; for (let k = h * part; k < (h + 1) * part; k++) s += ask[k]! * key[k]!; return s / Math.sqrt(part); })));
        values.forEach((v, j) => { for (let k = h * part; k < (h + 1) * part; k++) taken[k]! += near[j]! * v[k]!; });
      }
      const seen = this.weigh(`${name}.o`, taken), next = this.level(`${name}.n1`, x.map((v, k) => v + seen[k]!)), more = this.weigh(`${name}.down`, this.weigh(`${name}.up`, next).map(bend));
      return this.level(`${name}.n2`, next.map((v, k) => v + more[k]!));
    });
  }

  read(text: string): Answer { return this.judge(wordsOf(text), tempoIn(text)); }
  /** Finds the word each move hangs on: the one without which the model would be least sure of it. */
  point(text: string, { seen, moves }: Answer): void {
    const words = wordsOf(text), all = [...new Set([...seen, ...moves])];
    if (words.length < 2) { for (const m of all) m.word = words[0]!; return; }
    const without = words.map((_, i) => this.chances(words.filter((__, j) => j !== i)));
    for (const m of all) { const left = without.map((c) => c.get(m.target + m.way) ?? 0); m.word = words[left.indexOf(Math.min(...left))]!; }
  }
  private judge(words: string[], to: number | undefined): Answer {
    const { all, outside } = this.think(words), said = all.flatMap((m) => (m.way !== 'to' ? [m] : to === undefined ? [] : [{ ...m, to }])).sort((a, b) => b.sure - a.sure);
    const back = said.find((m) => m.target === 'undo' || m.target === 'reset');
    // Taking back the last change and taking back all of them are never both meant.
    const moves = said.filter((m) => m.sure > (outside ? CLEAR : SURE) && (m === back || (m.target !== 'undo' && m.target !== 'reset')));
    return { moves, guesses: moves.length ? [] : said.filter((m) => m.sure > MAYBE).slice(0, 2), outside, seen: said.slice(0, 4) };
  }
  /** How sure the model is of every move it could make, each under its target and its way. */
  private chances(words: string[]): Map<string, number> { return new Map(this.think(words).every); }

  private think(words: string[]): { all: Move[]; every: [string, number][]; outside: boolean } {
    const cut = words.flatMap((w) => this.cut(w)).slice(0, this.longest - 2);
    if (!cut.length) return { all: [], every: [], outside: false };
    let xs = [START, ...cut, END].map((p, i) => { const place = this.row('place', i); return this.level('n', this.row('words.weight', p).map((v, k) => v + place[k]!)); });
    for (let l = 0; l < this.layers; l++) xs = this.look(`layers.${l}`, xs);
    const keys = xs.map((x) => this.weigh('key', x)), values = xs.map((x) => this.weigh('value', x));
    // Each fader, voice and action asks the whole sentence its own question.
    const answer = (q: number): Numbers => {
      const question = this.row('questions', q), near = softmax(new Float32Array(keys.map((k) => k.reduce((s, v, i) => s + v * question[i]!, 0) / Math.sqrt(this.wide)))), out = new Float32Array(this.wide);
      values.forEach((v, j) => v.forEach((n, i) => { out[i]! += near[j]! * n; }));
      return out;
    };
    const own = (name: string, which: number, v: Numbers): Numbers => {
      const { shape: [, ways, size], at } = this.table(name), from = which * ways! * size!;
      return softmax(new Float32Array(Array.from({ length: ways! }, (_, c) => { let s = at[from + c * size! + size! - 1]!; for (let i = 0; i < size! - 1; i++) s += at[from + c * size! + i]! * v[i]!; return s; })));
    };
    const all: Move[] = [], every: [string, number][] = [], add = (target: Target, chances: Numbers, ways: readonly string[], v: Numbers) => {
      // The first way is to leave it alone.
      const best = 1 + chances.slice(1).indexOf(Math.max(...chances.slice(1))), sizes = this.weigh('sizes', v);
      all.push({ target, way: ways[best] as Way, size: SIZES[sizes.indexOf(Math.max(...sizes))]!, sure: chances[best]! });
      ways.forEach((way, i) => { if (i) every.push([target + way, chances[i]!]); });
    };
    DIALS.forEach((t, i) => { const v = answer(i); add(t, own('dials', i, v), DIAL_WAYS, v); });
    ASKED_VOICES.forEach((t, i) => { const v = answer(DIALS.length + i); add(t, softmax(this.weigh('voices', v)), VOICE_WAYS, v); });
    ACTIONS.forEach((t, i) => { const v = answer(DIALS.length + ASKED_VOICES.length + i); add(t, own('actions', i, v), ['none', 'do'], v); });
    return { all, every, outside: this.weigh('outside', answer(DIALS.length + ASKED_VOICES.length + ACTIONS.length))[0]! > 0 };
  }
}
