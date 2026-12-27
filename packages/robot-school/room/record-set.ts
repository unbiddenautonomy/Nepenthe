/** The set of demonstrations a person is recording: which lesson comes next, what is kept, and the tally. Nothing here draws. */
import { wrongWith, type Demo } from '../core/demo.ts';
import { told, type Told } from '../core/sides.ts';
import { LESSONS, TABLE_HASH, type Lesson } from '../core/spec.ts';

export const WANTED: Record<Lesson, number> = { A: 20, B: 20, C: 20, D: 40 };
export const MANY = LESSONS.reduce((sum, l) => sum + WANTED[l], 0);
export const WARM_UPS = 5, FIRST_LAYOUT = 50000;
/** The order the lessons come round in, so that stopping at any point leaves a balanced set. */
const ROUND: readonly Lesson[] = ['A', 'B', 'C', 'D', 'D'];

export interface Kept { v: 1; spec: string; warm: number; layout: number; demos: Demo[] }
export const fresh = (): Kept => ({ v: 1, spec: TABLE_HASH, warm: 0, layout: FIRST_LAYOUT, demos: [] });

/** The lesson that is offered next: the first place in the round that nothing fills yet. After the hundred it goes round again. */
export function nextLesson(kept: Kept): Lesson {
  if (kept.warm < WARM_UPS) return ROUND[kept.warm]!;
  const left = new Map<Lesson, number>(LESSONS.map((l) => [l, kept.demos.filter((d) => d.lesson === l).length]));
  for (let i = 0; ; i++) { const lesson = ROUND[i % ROUND.length]!, have = left.get(lesson)!; if (!have) return lesson; left.set(lesson, have - 1); }
}
/** What the browser kept, read as somebody else's input. Demonstrations from a table with other rules are left out, and counted. */
export function readKept(text: string | null): { kept: Kept; dropped: number } {
  try {
    const raw = JSON.parse(text ?? 'null') as Partial<Kept> | null;
    if (raw?.v !== 1 || !Array.isArray(raw.demos)) return { kept: fresh(), dropped: 0 };
    const demos = raw.demos.filter((d) => !wrongWith(d)), whole = (v: unknown, low: number) => (Number.isInteger(v) && (v as number) >= low ? (v as number) : low);
    return { kept: { ...fresh(), warm: whole(raw.warm, 0), layout: Math.max(whole(raw.layout, FIRST_LAYOUT), ...demos.map((d) => d.layout + 1)), demos }, dropped: raw.demos.length - demos.length };
  } catch { return { kept: fresh(), dropped: 0 }; }
}

export interface Tally { done: number; of: Record<Lesson, number>; left: number; right: number; thali: number; spoon: number }
const known = new WeakMap<Demo, Told>();
export const toldOf = (d: Demo): Told => { let t = known.get(d); if (!t) known.set(d, t = told(d)); return t; };
export function tally(demos: readonly Demo[]): Tally {
  const all = demos.map(toldOf), many = (is: (t: Told) => boolean) => all.filter(is).length;
  return { done: demos.length, of: Object.fromEntries(LESSONS.map((l) => [l, demos.filter((d) => d.lesson === l).length])) as Record<Lesson, number>, left: many((t) => t.side === 'left'), right: many((t) => t.side === 'right'), thali: many((t) => t.first === 'thali'), spoon: many((t) => t.first === 'spoon') };
}
/** The file that is handed over: a list, with one demonstration on each line. */
export const asFile = (demos: readonly Demo[]): string => `[\n${demos.map((d) => JSON.stringify(d)).join(',\n')}\n]\n`;
