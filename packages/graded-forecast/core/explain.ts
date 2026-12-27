/**
 * One of our forecasts taken apart: where it starts, what each input adds, and where it ends. Temperatures are in degrees
 * all the way. A chance of rain is added up as the log of its odds, and `chance` turns that into a share.
 */
import type { Name, RainName } from './pack.ts';
import { base, shap } from './shap.ts';
import type { Trees } from './trees.ts';

type Row = readonly (number | null)[];
/** What our models were told for one run, and what the straight-line fits are. `told` and `line` go by city and days ahead, and for temperature by hour too. */
export interface Fits<By> {
  inputs: string[]; told: By[][]; line: By[][];
  /** The fit's inputs on an average day. The first is always 1. */
  line_usual: By[][];
  learned_from: number;
  /** Five hundred past forecasts: how far each input moved each of them, and what it was. */
  many: { moved: number[][]; inputs: Row[] };
}
export interface Models { v: 1; month: string; run: string; temperature: Fits<[Row, Row]>; rain: Fits<Row> }
export type Topic = 'temperature' | 'rain';
export interface Which { city: number; lead: number; evening: boolean }

export interface Step { what: string; by: number }
/** `what` names an input, or is one of: `middle`, `ai` and `usual` for where a sum can start, `lean` for what the trees add on average, `season` for the time of year, and `miss` for the average miss of the last 30 days. */
export interface Parts { start: { what: 'middle' | 'ai' | 'usual'; at: number }; steps: Step[]; end: number }

const known = (row: Row | undefined): number[] => (row ?? []).map((x) => x ?? NaN);
const at = (topic: Topic, table: Models[Topic]['told'], { city, lead, evening }: Which): number[] => {
  const cell = table[city]?.[lead - 1];
  return known(topic === 'temperature' ? (cell as [Row, Row] | undefined)?.[Number(evening)] : (cell as Row | undefined));
};
/** What our models were told for one forecast, in the order of `inputs`. A missing one is NaN. */
export const inputsOf = (models: Models, topic: Topic, which: Which): number[] => at(topic, models[topic].told, which);

export const chance = (odds: number): number => 1 / (1 + Math.exp(-odds));
/** Which of the models' forecasts can be taken apart here. */
export const OPENS: Record<Topic, readonly (Name | RainName)[]> = { temperature: ['ours', 'line', 'running'], rain: ['trees', 'ours'] };

/** Takes apart what a model says when it is told `inputs`. Null when it cannot say anything, or is not one of ours. */
export function explain(models: Models, trees: Trees, topic: Topic, name: Name | RainName, which: Which, inputs: readonly number[]): Parts | null {
  const names = models[topic].inputs, input = (what: string) => inputs[names.indexOf(what)] ?? NaN;
  const done = (start: Parts['start'], steps: Step[]): Parts | null => { const end = steps.reduce((sum, s) => sum + s.by, start.at); return Number.isNaN(end) ? null : { start, steps, end }; };
  if (!OPENS[topic].includes(name)) return null;
  if (name === 'running') return done({ what: 'ai', at: input('ai') }, [{ what: 'miss', by: input('ai_30') }]);

  if (name === (topic === 'temperature' ? 'ours' : 'trees')) {
    const moved = shap(trees[topic], inputs), steps: Step[] = [];
    // The time of year is told as two numbers, which mean nothing apart.
    names.forEach((what, i) => { if (what === 'sine') steps.push({ what: 'season', by: moved[i]! + moved[i + 1]! }); else if (what !== 'cosine') steps.push({ what, by: moved[i]! }); });
    steps.sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
    if (topic === 'rain') return done({ what: 'usual', at: base(trees.rain) }, steps);
    return done({ what: 'middle', at: (input('physics') + input('ai')) / 2 }, [{ what: 'lean', by: base(trees.temperature) }, ...steps]);
  }

  // A straight line: from what it says on an average day, by how unusual today's inputs are.
  const weights = at(topic, models[topic].line, which), usual = at(topic, models[topic].line_usual, which), of = topic === 'temperature' ? ['physics', 'ai', 'sine', 'cosine'] : ['physics_root', 'ai_root', 'ensemble', 'sine', 'cosine'];
  const by = of.map((what, i) => weights[i + 1]! * (input(what) - usual[i + 1]!)), season = by.splice(-2);
  return done({ what: 'usual', at: weights.reduce((sum, w, i) => sum + w * usual[i]!, 0) }, [...by.map((x, i) => ({ what: of[i]!, by: x })), { what: 'season', by: season[0]! + season[1]! }]);
}
