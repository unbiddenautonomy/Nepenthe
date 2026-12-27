/** Every model in plain words, and the things that ours are told. */
import type { Models, Topic } from '../core/explain.ts';
import type { Name, RainName } from '../core/pack.ts';
import type { Trees } from '../core/trees.ts';
import { degrees, num, percent, signed } from './words.ts';

export type Any = Name | RainName;
export interface About { name: string; by: 'Ours' | 'ECMWF' | 'To beat'; how: string; facts: [string, string][] }
const count = (n: number) => n.toLocaleString('en-GB'), learned = (n: number | undefined) => (n ? `${count(Math.round(n / 1000) * 1000)} past forecasts` : 'Past forecasts');

/** What stands beside each name before the models' own files are here. */
export const SHORT: Record<Topic, Partial<Record<Any, [name: string, by: About['by']]>>> = {
  temperature: { ours: ['Boosted trees', 'Ours'], running: ['30-day fix', 'Ours'], line: ['Straight-line fit', 'Ours'], ai: ['AI model', 'ECMWF'], physics: ['Physics model', 'ECMWF'], same: ['Same as the last day', 'To beat'] },
  rain: { trees: ['Boosted trees', 'Ours'], ours: ['Logistic fit', 'Ours'], ensemble: ['50 physics runs', 'ECMWF'], usual: ['Usual for the season', 'To beat'], ai: ['AI model, yes or no', 'ECMWF'], physics: ['Physics model, yes or no', 'ECMWF'], same: ['Same as the last day', 'To beat'] },
};

const GLOBE = { ai: 'It learned how weather moves from 44 years of past weather, and steps the whole globe forward six hours at a time.', physics: 'It solves the equations of moving air, heat and water across the globe, in small steps of time, on a supercomputer.' };
const HOW: Record<Topic, Partial<Record<Any, (m: Models | null, t: Trees | null) => [string, [string, string][]]>>> = {
  temperature: {
    ours: (m, t) => [`${t ? count(t.temperature.trees.length) : 'Hundreds of'} small decision trees vote on how far the middle of the two ECMWF models is off. One set serves all 30 cities, so each city learns from the others.`, [['Kind', 'Gradient boosting (LightGBM)'], ['Reads', `${m ? m.temperature.inputs.length : 13} inputs`], ['Learned from', learned(m?.temperature.learned_from)], ['Runs', 'In your browser']]],
    running: () => ['The AI model, plus whatever it has missed by on average over the last 30 known days in this city, at this hour. Simple, and hard to beat.', [['Kind', 'Running average'], ['Reads', '2 inputs'], ['Learned from', '30 days'], ['Runs', 'In your browser']]],
    line: () => ['A weighted sum of both ECMWF models and the time of year. Every city, hour and day ahead has weights of its own.', [['Kind', 'Ridge regression'], ['Reads', '4 inputs'], ['Learned from', 'Every known day in this city'], ['Runs', 'In your browser']]],
    ai: () => [`AIFS Single. ${GLOBE.ai}`, [['Kind', 'Graph network and transformer'], ['Reads', 'The whole atmosphere'], ['Size', '994 MB'], ['Trained', '4 days on 16 GPUs']]],
    physics: () => [`IFS. ${GLOBE.physics}`, [['Kind', 'Equations, solved by computer'], ['Reads', 'The whole atmosphere'], ['Its grid', 'About 0.1 degrees'], ['We read it at', '0.25 degrees']]],
    same: () => ['The last reading known at the airport at this hour, repeated. A forecast that cannot beat this is worth nothing.', [['Kind', 'None'], ['Reads', '1 input']]],
  },
  rain: {
    trees: (m, t) => [`${t ? count(t.rain.trees.length) : 'Hundreds of'} small decision trees vote on the chance of rain. One set serves all the cities whose rain is graded.`, [['Kind', 'Gradient boosting (LightGBM)'], ['Reads', `${m ? m.rain.inputs.length : 8} inputs`], ['Learned from', learned(m?.rain.learned_from)], ['Runs', 'In your browser']]],
    ours: () => ['It weighs the rain in both models and the chance from ECMWF’s 50 runs, and turns them into an honest chance. Each city has weights of its own.', [['Kind', 'Logistic regression'], ['Reads', '5 inputs'], ['Learned from', 'Every known day in this city'], ['Runs', 'In your browser']]],
    ensemble: () => ['ECMWF runs its physics model 50 more times, each from a slightly different start. The chance is the share of runs with more than 1 mm.', [['Kind', 'Ensemble'], ['Reads', 'The whole atmosphere'], ['Runs', '50']]],
    usual: () => ['How often it has rained here within 20 days of this date.', [['Kind', 'A count'], ['Reads', 'The date']]],
    ai: () => [`AIFS Single’s rain for the day, read as a yes when it is 1 mm or more. ${GLOBE.ai}`, [['Kind', 'Graph network and transformer'], ['Size', '994 MB']]],
    physics: () => [`IFS’s rain for the day, read as a yes when it is 1 mm or more. ${GLOBE.physics}`, [['Kind', 'Equations, solved by computer']]],
    same: () => ['If it rained on the last day known, it says rain.', [['Kind', 'None'], ['Reads', '1 input']]],
  },
};
export function about(topic: Topic, name: Any, models: Models | null, trees: Trees | null): About {
  const [title, by] = SHORT[topic][name]!, [how, facts] = HOW[topic][name]!(models, trees);
  return { name: title, by, how, facts };
}

/** A model's average miss, as a reading less a forecast: above zero it was too cold. */
export const lean = (miss: number): string => (Math.abs(miss) < 0.05 ? 'none' : `${num(Math.abs(miss), 1)}° too ${miss > 0 ? 'cold' : 'warm'}`);
const warm = (x: number) => degrees(x, 1), mm = (root: number) => `${num(root * root, root * root < 10 ? 1 : 0)} mm`;
/** An input's name, how its value reads, and how far a slider may take it. */
interface Told { name: string; reads?: (x: number) => string; reach?: (x: number) => [low: number, high: number, step: number] }
const near = (x: number): [number, number, number] => [Math.round(x) - 8, Math.round(x) + 8, 0.1], misses = (): [number, number, number] => [-4, 4, 0.1], wet = (): [number, number, number] => [0, 8, 0.05];
export const TOLD: Record<string, Told> = {
  physics: { name: 'Physics model says', reads: warm, reach: near }, ai: { name: 'AI model says', reads: warm, reach: near }, difference: { name: 'Physics less AI', reads: (x) => `${signed(x, 1)}°` },
  physics_7: { name: 'Physics miss, 7 days', reads: lean, reach: misses }, physics_30: { name: 'Physics miss, 30 days', reads: lean, reach: misses }, ai_7: { name: 'AI miss, 7 days', reads: lean, reach: misses }, ai_30: { name: 'AI miss, 30 days', reads: lean, reach: misses },
  physics_root: { name: 'Rain in physics', reads: mm, reach: wet }, ai_root: { name: 'Rain in AI', reads: mm, reach: wet }, ensemble: { name: 'ECMWF’s 50 runs', reads: percent, reach: () => [0, 1, 0.02] },
  lead: { name: 'Days ahead', reads: (x) => num(x) }, evening: { name: 'Hour', reads: (x) => (x ? 'evening' : 'morning') }, season: { name: 'Time of year' }, sine: { name: 'Time of year' }, place: { name: 'City' },
  miss: { name: 'Its average miss' }, lean: { name: 'What they add on average' }, middle: { name: 'Middle of the two models' }, usual: { name: 'Usual here' },
};
/** `same` is a temperature in one, and a yes or a no in the other. */
export const toldOf = (topic: Topic, what: string): Told => (what !== 'same' ? TOLD[what] ?? { name: what } : topic === 'temperature' ? { name: 'Last reading here', reads: warm } : { name: 'Last day known', reads: (x) => (x ? 'rain' : 'dry') });
/** The inputs that a visitor may change, for each model that opens. */
export const CHANGES: Record<Topic, Partial<Record<Any, readonly string[]>>> = { temperature: { ours: ['physics', 'ai', 'ai_30', 'ai_7', 'physics_30'], line: ['physics', 'ai'], running: ['ai', 'ai_30'] }, rain: { trees: ['physics_root', 'ai_root', 'ensemble'], ours: ['physics_root', 'ai_root', 'ensemble'] } };
