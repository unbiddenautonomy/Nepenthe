/**
 * One of our forecasts taken apart: where it starts, what each input adds, and where it ends. Temperatures are in degrees
 * all the way. A chance of rain is added up as the log of its odds, and `chance` turns that into a share.
 */
import type { Name, RainName } from './pack.ts';
import { base, shap } from './shap.ts';
import type { Forest, Trees } from './trees.ts';

type Row = readonly (number | null)[];
/** Five hundred past forecasts: how far each input moved each of them, and what it was. */
export interface Many { moved: number[][]; inputs: Row[] }
/** What our models were told for one run, and what the straight-line fits are. `told` and `line` go by city and days ahead, and for temperature by hour too. */
export interface Fits<By> {
  inputs: string[]; told: By[][]; line: By[][];
  /** The fit's inputs on an average day. The first is always 1. */
  line_usual: By[][];
  learned_from: number; many: Many;
}
export interface Models { v: 1; month: string; run: string; temperature: Fits<[Row, Row]>; rain: Fits<Row> }
/** The big trees, and what they were told for the newest run that they spoke for. */
export interface Grove extends Forest { v: 1; month: string; run: string; told: [Row, Row][][]; learned_from: number; many: Many }
/** Every file about our own models. */
export interface Opened { models: Models; trees: Trees; grove: Grove }
export type Topic = 'temperature' | 'rain';
export interface Which { city: number; lead: number; evening: boolean }

export interface Step { what: string; by: number }
/** `what` names an input, or is one of: `middle`, `average`, `ai` and `usual` for where a sum can start, `lean` for what the trees add on average, `season` for the time of year, `net` for the neural network, and `miss` for the average miss of the last 30 days. */
export interface Parts { start: { what: 'middle' | 'average' | 'ai' | 'usual'; at: number }; steps: Step[]; end: number }

/** The models that hear all seven weather models. The best one is the average of the big trees and the neural network. */
const LARGE: readonly (Name | RainName)[] = ['grove', 'team'];
export interface Behind { inputs: string[]; told: [Row, Row][][] | Row[][]; forest: Forest; many: Many }
/** The trees that a model rests on, with what they were told. */
export const behind = ({ models, trees, grove }: Opened, topic: Topic, name: Name | RainName): Behind =>
  (topic === 'temperature' && LARGE.includes(name) ? { ...grove, forest: grove } : { ...models[topic], forest: trees[topic] });

const known = (row: Row | undefined): number[] => (row ?? []).map((x) => x ?? NaN);
const at = (topic: Topic, table: Behind['told'], { city, lead, evening }: Which): number[] => {
  const cell = table[city]?.[lead - 1];
  return known(topic === 'temperature' ? (cell as [Row, Row] | undefined)?.[Number(evening)] : (cell as Row | undefined));
};
/** What a model was told for one forecast, in the order of its inputs. A missing one is NaN. */
export const inputsOf = (files: Opened, topic: Topic, name: Name | RainName, which: Which): number[] => at(topic, behind(files, topic, name).told, which);

export const chance = (odds: number): number => 1 / (1 + Math.exp(-odds));
/** Which of the models' forecasts can be taken apart here. */
export const OPENS: Record<Topic, readonly (Name | RainName)[]> = { temperature: ['team', 'grove', 'ours', 'line', 'running'], rain: ['trees', 'ours'] };

/** Inputs that mean nothing apart, such as the two numbers for the time of year. */
const TOGETHER: Record<string, string> = { sine: 'season', cosine: 'season', latitude: 'place', longitude: 'place', height: 'place' };
export const together = (what: string): string => TOGETHER[what] ?? what;

/** Takes apart what a model says when it is told `inputs`. The best one needs what the network said too. Null when it cannot say anything, or is not one of ours. */
export function explain(files: Opened, topic: Topic, name: Name | RainName, which: Which, inputs: readonly number[], net: number | null = null): Parts | null {
  const { inputs: names, forest } = behind(files, topic, name), input = (what: string) => inputs[names.indexOf(what)] ?? NaN;
  const done = (start: Parts['start'], steps: Step[]): Parts | null => { const end = steps.reduce((sum, s) => sum + s.by, start.at); return Number.isNaN(end) ? null : { start, steps, end }; };
  if (!OPENS[topic].includes(name)) return null;
  if (name === 'running') return done({ what: 'ai', at: input('ai') }, [{ what: 'miss', by: input('ai_30') }]);

  if (name !== 'line' && !(topic === 'rain' && name === 'ours')) {
    if (!inputs.length) return null;
    // The best model takes half of what the trees say, and half of what the network says.
    const share = name === 'team' ? 0.5 : 1, sums = new Map<string, number>(), moved = shap(forest, inputs);
    names.forEach((what, i) => { sums.set(together(what), (sums.get(together(what)) ?? 0) + moved[i]! * share); });
    const steps = [...sums].map(([what, by]): Step => ({ what, by })).sort((a, b) => Math.abs(b.by) - Math.abs(a.by)), lean = base(forest) * share;
    if (topic === 'rain') return done({ what: 'usual', at: lean }, steps);
    if (name === 'ours') return done({ what: 'middle', at: (input('physics') + input('ai')) / 2 }, [{ what: 'lean', by: lean }, ...steps]);
    const start = input('average');
    return done({ what: 'average', at: start }, [...(name === 'team' ? [{ what: 'net', by: ((net ?? NaN) - start) / 2 }] : []), { what: 'lean', by: lean }, ...steps]);
  }

  // A straight line: from what it says on an average day, by how unusual today's inputs are.
  const fits = files.models[topic], weights = at(topic, fits.line, which), usual = at(topic, fits.line_usual, which), of = topic === 'temperature' ? ['physics', 'ai', 'sine', 'cosine'] : ['physics_root', 'ai_root', 'ensemble', 'sine', 'cosine'];
  const by = of.map((what, i) => weights[i + 1]! * (input(what) - usual[i + 1]!)), season = by.splice(-2);
  return done({ what: 'usual', at: weights.reduce((sum, w, i) => sum + w * usual[i]!, 0) }, [...by.map((x, i) => ({ what: of[i]!, by: x })), { what: 'season', by: season[0]! + season[1]! }]);
}
