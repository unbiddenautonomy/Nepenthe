/**
 * One try in the workshop: some weather models, some features and a way to learn. It learns from the first months, is scored on
 * the practice months, and is set the exam on the last ones, which nobody should look at before choosing.
 */
import { dice } from './dice.ts';
import { dayOf } from './days.ts';
import { FEATURES, told, type Column, type Feature, type Site, type Told } from './features.ts';
import { LEARN, type Learner } from './learn.ts';
import { readCity, WEATHER, type City, type Columns, type Weather } from './pack.ts';
import { row, type Losses, type Row } from './score.ts';

export interface Choice { learner: Learner; models: readonly Weather[]; features: readonly Feature[] }
/** `workshop.json`. The columns are those of one city, and the file has the cities one after another. */
export interface Kit extends Columns { practice: string; exam: string }
export type Part = 'practice' | 'exam';
/** What was missed on each day, added up over the cities and both hours. */
export interface Missed { total: Float64Array; count: Float64Array }
export interface Graded { practice: Missed; exam: Missed }
export interface Marks extends Graded { /** The plain average of the weather models that it heard. */ plain: Graded; took: number; /** How many forecasts it learned from. */ learned: number }

const WARM_UP = 31, UNKNOWN = 5, SEED = 7;

export class Workshop {
  readonly #cities: City[]; readonly #sites: readonly Site[]; readonly #starts: Record<Part | 'end', number>; readonly #days: number;
  readonly #told = new Map<string, Told>(); #from: Int32Array | null = null; #graded: Uint8Array | null = null;

  constructor(about: Kit, bytes: ArrayBuffer, sites: readonly Site[]) {
    const all = readCity({ ...about, columns: sites.flatMap((_, n) => about.columns.map(([name, by]): [string, number] => [`${n} ${name}`, by])) }, bytes), first = dayOf(about.first);
    this.#sites = sites; this.#days = about.days;
    this.#cities = sites.map((_, n) => ({ first, days: about.days, column: (name) => all.column(`${n} ${name}`) }));
    this.#starts = { practice: dayOf(about.practice) - first, exam: dayOf(about.exam) - first, end: about.days };
  }

  /** The features rest on the chosen models, so each choice of models has its own. */
  toldBy(models: readonly Weather[]): Told {
    const key = models.join(), had = this.#told.get(key) ?? told(this.#cities, this.#sites, models, dice(SEED));
    this.#told.delete(key); this.#told.set(key, had);
    if (this.#told.size > 4) this.#told.delete(this.#told.keys().next().value!);
    return had;
  }

  /** The forecasts that every try is graded on: those that all seven models made, whatever is ticked. */
  graded(): Uint8Array {
    return this.#graded ??= (() => {
      const all = this.toldBy(WEATHER), of = WEATHER.map((m) => all.column(m));
      return Uint8Array.from(all.read, (x, i) => Number(!Number.isNaN(x) && of.every((c) => !Number.isNaN(c[i]!))));
    })();
  }

  * try({ learner, models, features }: Choice): Generator<number, Marks, undefined> {
    const began = performance.now(), t = this.toldBy(models), names = features.flatMap((f): readonly string[] => (f === 'apart' ? models : FEATURES[f])), y = t.read.map((x, i) => x - t.base[i]!);
    this.#from ??= (() => { const out: number[] = []; for (let n = 0; n < t.cities; n++) for (let r = WARM_UP; r < this.#starts.practice - UNKNOWN; r++) for (let s = 0; s < 2; s++) out.push((n * t.days + r) * 2 + s); return Int32Array.from(out); })();
    const from = this.#from.filter((i) => !Number.isNaN(y[i]!)), x = names.map((name) => t.column(name));
    const said = names.length ? yield* LEARN[learner]({ x, names: names.map((name) => name === 'place'), y, from, random: dice(SEED) }) : new Float64Array(y.length).fill(median(from, y));
    return { ...this.mark(said.map((v, i) => v + t.base[i]!)), plain: this.mark(t.base), took: performance.now() - began, learned: from.length };
  }

  /** Grades any forecast of these days. */
  mark(said: Column): Graded {
    const t = this.toldBy(WEATHER), graded = this.graded(), missed = (): Missed => ({ total: new Float64Array(this.#days), count: new Float64Array(this.#days) }), out = { practice: missed(), exam: missed() };
    for (let n = 0; n < t.cities; n++) for (let r = this.#starts.practice; r < this.#days; r++) for (let s = 0; s < 2; s++) {
      const i = (n * t.days + r) * 2 + s, off = Math.abs(said[i]! - t.read[i]!), into = r < this.#starts.exam ? out.practice : out.exam;
      if (!graded[i] || Number.isNaN(off)) continue;
      into.total[r]! += off; into.count[r]! += 1;
    }
    return out;
  }

  /** What there is without learning anything: each weather model as it is, and the plain average of them. */
  raw(name: Weather | 'average'): Graded { const t = this.toldBy(WEATHER), own = name === 'average' ? null : t.column(name); return this.mark(own ? t.base.map((x, i) => x + own[i]!) : t.base); }
}

/** With nothing to look at, there is still one number to learn: by how much the average is off as a whole. */
const median = (rows: Int32Array, y: Float64Array): number => { const sorted = Float64Array.from(rows, (i) => y[i]!).sort(); return sorted[sorted.length >> 1]!; };

export const averageOf = ({ total, count }: Missed): number => total.reduce((a, b) => a + b, 0) / count.reduce((a, b) => a + b, 0);
/** One try against another, on the same days: how far apart they are, with the range that chance leaves open. Above zero, the first misses by more. */
export function against(a: Missed, b: Missed): { gap: number; low: number; high: number } | null {
  const losses: Losses = { names: ['a', 'b'], first: 0, total: [a.total, b.total], count: a.count }, got: Row | null = row(losses), gap = got?.gaps?.[0];
  return gap ? { gap: gap[2], low: gap[3], high: gap[4] } : null;
}
