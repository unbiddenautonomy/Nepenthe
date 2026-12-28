/** Every model in plain words, and the things that ours are told. */
import type { Feature } from '../core/features.ts';
import { together, type Opened, type Topic } from '../core/explain.ts';
import { WEATHER, type Name, type RainName, type Weather } from '../core/pack.ts';
import { FEATURE, MODEL } from './names.ts';
import { degrees, num, percent, signed } from './words.ts';

export type Any = Name | RainName;
export interface About { name: string; by: string; what: string; how: string; facts: [string, string][] }
const count = (n: number) => n.toLocaleString('en-GB'), learned = (n: number | undefined) => (n ? `${count(Math.round(n / 1000) * 1000)} past forecasts` : 'Past forecasts');

/** Each forecaster's name, who made it, and what it is in a few words. */
const theirs = (m: Weather): Short => [MODEL[m][0], MODEL[m][1], MODEL[m][2] === 'AI' ? 'AI model' : 'Physics model'], LAST: Short = ['Same as the last day', 'No model', 'The simplest guess'];
type Short = [name: string, by: string, what: string];
export const SHORT: Record<Topic, Partial<Record<Any, Short>>> = {
  temperature: {
    ...(Object.fromEntries(WEATHER.map((m) => [m, theirs(m)])) as Record<Weather, Short>),
    team: ['Our best model', 'This project', 'Trees and a neural network'], grove: ['Boosted trees, large', 'This project', 'Hears all seven weather models'], net: ['Neural network', 'This project', 'Hears all seven weather models'], ours: ['Boosted trees, small', 'This project', 'Hears only ECMWF’s two'],
    blend: ['Corrected average', 'This project', 'All seven, less what each missed lately'], running: ['30-day correction', 'This project', 'ECMWF’s AI model, plus what it missed lately'], line: ['Straight-line fit', 'This project', 'A weighted sum of ECMWF’s two'], same: LAST,
  },
  rain: {
    trees: ['Our best model', 'This project', 'Boosted trees'], ours: ['Straight-line fit', 'This project', 'Logistic regression'], ensemble: ['50 runs of IFS', 'ECMWF', 'The share of them with rain'], usual: ['Usual for the season', 'No model', 'How often it rains at this time of year'],
    ai: ['AIFS', 'ECMWF', 'AI weather model, a yes or a no'], physics: ['IFS', 'ECMWF', 'Physics weather model, a yes or a no'], same: LAST,
  },
};
/** What a forecaster is called in the middle of a sentence. */
const CALLED: Partial<Record<Any, string>> = { team: 'our best model', trees: 'our best model', grove: 'our large trees', net: 'our neural network', ours: 'our small trees', blend: 'the corrected average', running: 'the 30-day correction', line: 'the straight-line fit', ai: 'ECMWF’s AI model', physics: 'ECMWF’s physics model', ensemble: 'the count of 50 runs', usual: 'the usual for the season', same: 'repeating the last day' };
export const calledOf = (topic: Topic, name: Any): string => (topic === 'rain' && name === 'ours' ? 'the straight-line fit' : CALLED[name] ?? SHORT.temperature[name]![0]);
/** What a mark looks like: ours, a physics model, an AI model, or a simple rival. */
export const kindOf = (name: string): 'best' | 'physics' | 'ai' | 'before' => (name === 'ensemble' ? 'physics' : name === 'same' || name === 'usual' ? 'before' : name in MODEL ? (MODEL[name as Weather][2] === 'AI' ? 'ai' : 'physics') : 'best');

const GLOBE = { ai: 'It learned how weather moves from 44 years of past weather, and steps the whole globe forward six hours at a time.', physics: 'It solves the equations of moving air, heat and water across the globe, in small steps of time, on a supercomputer.' };
type How = [string, [string, string][]];
const BOOSTED: [string, string] = ['Kind', 'Gradient boosting (LightGBM)'], HERE: [string, string] = ['Runs', 'In your browser'], GLOBAL: [string, string] = ['Reads', 'The whole atmosphere'], CITY: [string, string] = ['Learned from', 'Every known day in this city'];
const lent = (how: string, kind: string, from: string): How => [`${how} NOAA starts it every day from ECMWF’s picture of the air.`, [['Kind', kind], GLOBAL, ['Learned from', from]]];
const HOW: Record<Topic, Partial<Record<Any, (o: Opened | null) => How>>> = {
  temperature: {
    team: (o) => [`The average of our large boosted trees and our neural network. Both start from all seven weather models, and correct them with ${o ? o.grove.inputs.length : 35} clues, such as what the models missed lately. They err in different ways, so together they do better than either.`, [['Kind', 'Two models as one'], ['Learned from', learned(o?.grove.learned_from)], ['Fitted again', 'Every month']]],
    grove: (o) => [`${o ? count(o.grove.trees.length) : 'Hundreds of'} decision trees vote on how far the average of the seven weather models is off. They are told of recent misses, momentum, neighbours, and days that looked like this one.`, [BOOSTED, ['Reads', `${o ? o.grove.inputs.length : 35} inputs`], ['Learned from', learned(o?.grove.learned_from)], HERE]],
    net: () => ['Two small networks of 64 and 32 cells, told the same as the large trees. A network bends smoothly where trees go in steps.', [['Kind', 'Neural network'], ['Reads', '35 inputs'], ['Runs', 'In the daily job']]],
    blend: () => ['The plain average of the seven weather models, after each has had its own average miss of the last 30 days taken off.', [['Kind', 'An average'], ['Reads', '7 models'], ['Learned from', '30 days']]],
    ours: (o) => [`${o ? count(o.trees.temperature.trees.length) : 'Hundreds of'} small decision trees vote on how far the middle of the two ECMWF models is off. This was our first model, and it hears only those two.`, [BOOSTED, ['Reads', `${o ? o.models.temperature.inputs.length : 13} inputs`], ['Learned from', learned(o?.models.temperature.learned_from)], HERE]],
    running: () => ['ECMWF’s AI model, plus whatever it has missed by on average over the last 30 known days in this city, at this hour. Simple, and hard to beat.', [['Kind', 'Running average'], ['Reads', '2 inputs'], ['Learned from', '30 days'], HERE]],
    line: () => ['A weighted sum of both ECMWF models and the time of year. Every city, hour and day ahead has weights of its own.', [['Kind', 'Ridge regression'], ['Reads', '4 inputs'], CITY, HERE]],
    ai: () => [`AIFS Single, the AI model on the Forecast map. ${GLOBE.ai}`, [['Kind', 'Graph network and transformer'], GLOBAL, ['Size', '994 MB'], ['Trained', '4 days on 16 GPUs']]],
    physics: () => [`The physics model on the Forecast map. ${GLOBE.physics}`, [['Kind', 'Equations, solved by computer'], GLOBAL, ['Its grid', 'About 0.1 degrees'], ['We read it at', '0.25 degrees']]],
    gfs: () => [`America’s global model. ${GLOBE.physics}`, [['Kind', 'Equations, solved by computer'], GLOBAL, ['We read it at', '0.25 degrees']]],
    graphcast: () => lent('It passes messages across a mesh laid around the globe.', 'Graph network', '39 years, then ECMWF’s own analyses'),
    aurora: () => lent('One model for many jobs, from storms to air quality.', 'Transformer', 'Over a million hours of weather and climate'),
    pangu: () => lent('It looks at the air as a block with height, as well as length and width.', '3D transformer', '39 years of past weather'),
    fourcastnet: () => lent('It treats the weather as waves on a ball.', 'Spherical Fourier network', '37 years of past weather'),
    same: () => ['The last reading known at the airport at this hour, repeated. A forecast that cannot beat this is worth nothing.', [['Kind', 'None'], ['Reads', '1 input']]],
  },
  rain: {
    trees: (o) => [`${o ? count(o.trees.rain.trees.length) : 'Hundreds of'} small decision trees vote on the chance of rain. One set serves all the cities whose rain is graded.`, [BOOSTED, ['Reads', `${o ? o.models.rain.inputs.length : 8} inputs`], ['Learned from', learned(o?.models.rain.learned_from)], HERE]],
    ours: () => ['It weighs the rain in both models and the chance from ECMWF’s 50 runs, and turns them into an honest chance. Each city has weights of its own.', [['Kind', 'Logistic regression'], ['Reads', '5 inputs'], CITY, HERE]],
    ensemble: () => ['ECMWF runs its physics model 50 more times, each from a slightly different start. The chance is the share of runs with more than 1 mm.', [['Kind', 'Ensemble'], GLOBAL, ['Runs', '50']]],
    usual: () => ['How often it has rained here within 20 days of this date.', [['Kind', 'A count'], ['Reads', 'The date']]],
    ai: () => [`AIFS Single’s rain for the day, read as a yes when it is 1 mm or more. ${GLOBE.ai}`, [['Kind', 'Graph network and transformer'], ['Size', '994 MB']]],
    physics: () => [`IFS’s rain for the day, read as a yes when it is 1 mm or more. ${GLOBE.physics}`, [['Kind', 'Equations, solved by computer']]],
    same: () => ['If it rained on the last day known, it says rain.', [['Kind', 'None'], ['Reads', '1 input']]],
  },
};
export function about(topic: Topic, name: Any, files: Opened | null): About {
  const [title, by, what] = SHORT[topic][name]!, [how, facts] = HOW[topic][name]!(files);
  return { name: title, by, what, how, facts };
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
  miss: { name: 'Its average miss' }, lean: { name: 'The usual correction' }, middle: { name: 'Middle of the two models' }, usual: { name: 'Usual here' }, net: { name: 'Our neural network’s view' },
};
/** What the big trees are told: each weather model against the average, and the engineered features. Those that are misses say which way they lean. */
const MISSES = ['lag_1', 'lag_2', 'lag_3', 'week', 'month', 'fading', 'other_hour', 'neighbours', 'alike', 'last_year'], gap = (x: number) => `${signed(x, 1)}°`;
const large = (what: string): Told =>
  what in MODEL ? { name: `${MODEL[what as Weather][0]} against the average`, reads: gap }
    : { name: FEATURE[together(what) as Feature] ?? TOLD[what]?.name ?? what, reads: MISSES.includes(what) ? lean : ['average', 'spread', 'swing'].includes(what) ? warm : what === 'rain' ? mm : what === 'chance' ? percent : TOLD[what]?.reads ?? gap, reach: what === 'jump' ? near : misses };
/** Whether a model is one of those that hear all seven weather models. */
export const isLarge = (topic: Topic, name: Any): boolean => topic === 'temperature' && (name === 'grove' || name === 'team');
/** `same` is a temperature in one, and a yes or a no in the other. */
export const toldOf = (topic: Topic, what: string, name: Any = 'ours'): Told => (isLarge(topic, name) ? large(what) : what !== 'same' ? TOLD[what] ?? { name: what } : topic === 'temperature' ? { name: 'Last reading here', reads: warm } : { name: 'Last day known', reads: (x) => (x ? 'rain' : 'dry') });
/** The inputs that a visitor may change, for each model that opens. The network is not here, so the best model cannot be asked again. */
export const CHANGES: Record<Topic, Partial<Record<Any, readonly string[]>>> = { temperature: { grove: ['lag_1', 'week', 'month', 'alike', 'neighbours', 'jump'], ours: ['physics', 'ai', 'ai_30', 'ai_7', 'physics_30'], line: ['physics', 'ai'], running: ['ai', 'ai_30'] }, rain: { trees: ['physics_root', 'ai_root', 'ensemble'], ours: ['physics_root', 'ai_root', 'ensemble'] } };
