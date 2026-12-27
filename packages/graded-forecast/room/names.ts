/** What the weather models and the engineered features are called. */
import type { Feature } from '../core/features.ts';
import type { Weather } from '../core/pack.ts';

/** Each weather model's name, whose it is, and how it works. */
export const MODEL: Record<Weather, readonly [name: string, whose: string, how: 'physics' | 'AI']> = {
  physics: ['IFS', 'ECMWF', 'physics'], ai: ['AIFS', 'ECMWF', 'AI'], gfs: ['GFS', 'NOAA', 'physics'], graphcast: ['GraphCast', 'Google', 'AI'], aurora: ['Aurora', 'Microsoft', 'AI'], pangu: ['Pangu-Weather', 'Huawei', 'AI'], fourcastnet: ['FourCastNet', 'NVIDIA', 'AI'],
};
export const FEATURE: Record<Feature, string> = {
  lag_1: 'Lag 1', lag_2: 'Lag 2', lag_3: 'Lag 3', week: 'Rolling mean, 7 days', month: 'Rolling mean, 30 days', fading: 'Fading mean', momentum: 'Momentum', swing: 'Volatility',
  alike: 'Days like this one', neighbours: 'Neighbours', other_hour: 'The other hour', last_year: 'This time last year',
  average: 'Average forecast', apart: 'Each model’s own view', spread: 'Disagreement', jump: 'Jump', trend: 'Trend', revision: 'Change of mind', range: 'Range of the day', rain: 'Rain', chance: 'Chance of rain',
  place: 'Which city', position: 'Place on the map', season: 'Season', evening: 'Hour', weekday: 'Day of the week', dice: 'A roll of the dice',
};
