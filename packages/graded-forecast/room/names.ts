/** What the weather models and the features are called. */
import type { Feature } from '../core/features.ts';
import type { Weather } from '../core/pack.ts';

/** Each weather model's name, whose it is, and how it works. */
export const MODEL: Record<Weather, readonly [name: string, whose: string, how: 'physics' | 'AI']> = {
  physics: ['IFS', 'ECMWF', 'physics'], ai: ['AIFS', 'ECMWF', 'AI'], gfs: ['GFS', 'NOAA', 'physics'], graphcast: ['GraphCast', 'Google', 'AI'], aurora: ['Aurora', 'Microsoft', 'AI'], pangu: ['Pangu-Weather', 'Huawei', 'AI'], fourcastnet: ['FourCastNet', 'NVIDIA', 'AI'],
};
/** Plain words for each feature. A miss is what the airport read less what the models said. */
export const FEATURE: Record<Feature, string> = {
  lag_1: 'Last miss', lag_2: 'The miss before that', lag_3: 'Third last miss', week: 'Average miss, 7 days', month: 'Average miss, 30 days', fading: 'Average miss, newest count most', momentum: 'Are misses growing?', swing: 'How erratic misses are',
  alike: 'Misses on similar days', neighbours: 'Misses in nearby cities', other_hour: 'Miss at the other hour', last_year: 'Misses this time last year',
  average: 'Average of the models', apart: 'Each model’s own forecast', spread: 'How far the models disagree', jump: 'Change since the last reading', trend: 'Warming or cooling, 3 days', revision: 'Change since yesterday’s forecast', range: 'From morning to evening', rain: 'Expected rain', chance: 'Chance of rain',
  place: 'Which city', position: 'Position and height', season: 'Time of year', evening: 'Morning or evening', weekday: 'Day of the week', dice: 'A random number',
};
/** What people who build models call it. */
export const TERM: Partial<Record<Feature, string>> = {
  lag_1: 'lag 1', lag_2: 'lag 2', lag_3: 'lag 3', week: 'rolling mean', month: 'rolling mean', fading: 'fading mean', momentum: 'momentum', swing: 'volatility', alike: 'nearest days', neighbours: 'spatial lag', other_hour: 'cross lag', last_year: 'yearly lag',
  spread: 'spread', jump: 'difference', trend: 'trend', revision: 'revision', range: 'range',
};
