/** The Card: what our best model is, what it learned from, how good it is, and what it is not for. Every number comes from the job's files. */
import { dayOf } from '../core/days.ts';
import { headline, type League, type Name } from '../core/pack.ts';
import { facts, html } from './make.ts';
import type { Fill } from './panels.ts';
import { degrees, longDay, percent } from './words.ts';

/** Earlier work: what it is called, whose it is, and what this room took from it. */
const PRIOR: readonly (readonly [string, string, string])[] = [
  ['AIFS, ECMWF’s data-driven forecasting system', 'Lang and others, 2024', 'The AI forecaster in the league.'],
  ['GraphCast, Pangu-Weather, FourCastNet and Aurora', 'Google DeepMind, Huawei, NVIDIA and Microsoft, 2023 to 2025', 'Four more AI models in the league. They are run every day by NOAA and Colorado State University, whose archive Radford and others describe, 2025.'],
  ['WeatherBench 2', 'Rasp and others, 2023', 'How AI and physics are scored side by side: on the same days and places, and against simple rivals.'],
  ['MAUSAM', 'Gupta, Sheshadri and Suri, 2025', 'Why the first judge is a thermometer. Seven AI models over the monsoon did worse by observations than by reanalysis.'],
  ['The verifying reference decides', 'Torghabeh and Alizadeh, 2026', 'The switch of judge.'],
  ['Neural networks for post-processing ensemble weather forecasts', 'Rasp and Lerch, 2018', 'One model for all cities, which is told what city it is in.'],
  ['Post-processing AI weather models', 'Australia’s Bureau of Meteorology, 2025', 'The 30 days that the simple correction remembers.'],
  ['Adaptive conformal inference', 'Gibbs and Candès, 2021', 'The range around our forecast, which widens after a miss and narrows after a hit.'],
  ['Stable reliability diagrams', 'Dimitriadis, Gneiting and Jordan, 2021', 'The curves that test a chance of rain, with no bins picked by hand.'],
  ['Comparing predictive accuracy', 'Diebold and Mariano, 1995, and Harvey, Leybourne and Newbold, 1997', 'The test of two forecasters in one city.'],
  ['Model Verification Bench, and Operational WeatherBench', 'Daily scoreboards of weather models', 'They were here first. This one adds Indian cities, two judges, a correction that can be opened, and you.'],
];

const worst = (grades: League, period: 'replayed' | 'live') => {
  const seasons = Object.entries(grades.band[period]).filter(([name, lead]) => name !== 'all' && lead[0]?.[0] !== null).map(([name, lead]) => ({ name, share: lead[0]![0]! }));
  return seasons.sort((a, b) => a.share - b.share);
};

export const fill: Fill = async (into, o) => {
  const { grove, trees } = await o.models(), g = o.grades, period = headline(g), t = g.temperature[period].airport, miss = (name: Name) => degrees(t.average[0]?.[t.forecasters.indexOf(name)], 2);
  const calls = t.cities.better['running-team']?.[0] ?? [], of = (kind: number) => calls.filter((b) => b === kind).length, share = g.band[period]['all']?.[0]?.[0] ?? null, seasons = worst(g, period), [low, high] = [seasons[0], seasons.at(-1)];
  into.replaceChildren(
    facts(
      ['What it is', `${grove.trees.length} decision trees and two small neural networks. Both correct the average of seven weather models, two of physics and five of AI, and the forecast is the average of what they say. They work for 30 Indian cities, at 5:30 in the morning and in the evening, one to five days ahead. ${trees.rain.trees.length} more trees give the chance of rain.`],
      ['What it learned from', `${grove.learned_from.toLocaleString('en-GB')} past forecasts and what the airports then read, from March 2024 on. It is told ${grove.inputs.length} engineered features, such as recent misses, momentum and days that looked like this one. It is fitted again on the first of every month. This is the fit of ${longDay(dayOf(grove.month))}.`],
      ['How good it is', `A day ahead it misses by ${miss('team')} on average. The 30-day correction misses by ${miss('running')}, ECMWF’s AI model by ${miss('ai')} and its physics model by ${miss('physics')}. ${period === 'replayed' ? 'These are replays, in which it was told only what was known at the time.' : 'All were saved before the weather came.'}`],
      ['Where it adds little', `City by city, it surely beats the simple 30-day correction in ${of(2)} of ${calls.length}. In ${of(0)} the two are too close to call, and in ${of(1) || 'none'} the correction is better.`],
      ['Its range', share === null ? 'It should hold four outcomes in five.' : `It should hold four outcomes in five, and held ${percent(share)}. ${low && high ? `By season it runs from ${percent(low.share)} in ${low.name} to ${percent(high.share)} in ${high.name}.` : ''}`],
      ['What to doubt', 'The replayed days were looked at while the room was planned, and again when the best of our models was picked, so they are no clean test. Only the live record is. An airport’s thermometer is one point, and a city is not.'],
      ['Not for', 'Warnings, farming, flying, or any decision that matters. For those there is the India Meteorological Department.'],
      ['Licences', 'ECMWF’s forecasts are under CC BY 4.0, and are reduced here to thirty points and a map. The other five weather models are run by NOAA, whose output is open to all. The airport readings from NOAA and the US Aviation Weather Center and the coastline from Natural Earth are in the public domain. The code is not under an open licence.']),
    html('h3', {}, 'What it is built on'),
    html('ul', { class: 'prior' }, ...PRIOR.map(([what, who, gave]) => html('li', {}, html('b', {}, what), ` ${who}. ${gave}`))));
  return () => {};
};
