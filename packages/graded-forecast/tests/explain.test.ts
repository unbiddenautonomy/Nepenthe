import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { bench, chased, OURS } from '../core/bench.ts';
import { chance, explain, inputsOf, OPENS, type Grove, type Models, type Opened, type Topic } from '../core/explain.ts';
import { both, readCity, type Columns, type League, type Place, type Today } from '../core/pack.ts';
import type { Trees } from '../core/trees.ts';

// One real night's files, as the job packed them.
const file = (name: string) => readFileSync(new URL(`fixture/${name}`, import.meta.url)), json = <T>(name: string) => JSON.parse(file(name).toString()) as T;
const files: Opened = { models: json<Models>('models.json'), trees: json<Trees>('trees.json'), grove: json<Grove>('grove.json') }, today = json<Today>('today.json'), league = json<League>('league.json'), about = json<Columns>('columns.json'), others = json<Columns>('others.json'), places = JSON.parse(readFileSync(new URL('../places.json', import.meta.url), 'utf8')) as Place[];

test('every forecast of ours, taken apart, ends on the number that the job saved', () => {
  let many = 0;
  for (const topic of ['temperature', 'rain'] as Topic[]) for (const name of OPENS[topic]) places.forEach((place, city) => {
    if (topic === 'rain' && !place.rain) return;
    for (let lead = 1; lead <= 5; lead++) for (const evening of topic === 'rain' ? [false] : [false, true]) {
      const which = { city, lead, evening }, said = (who: 'ours' | 'net') => today[evening ? 'pm' : 'am'][who][city]![lead - 1]!, parts = explain(files, topic, name, which, inputsOf(files, topic, name, which), said('net'));
      const saved = topic === 'rain' ? today.rain[name as 'ours'][city]![lead - 1]! : said(name as 'ours');
      assert.ok(parts, `${name} says nothing for ${place.name}`);
      const end = topic === 'rain' ? chance(parts.end) : parts.end;
      // The job saves hundredths of a degree and ten-thousandths of a chance, and packs its fits in as few digits.
      assert.ok(Math.abs(end - saved) < (topic === 'rain' ? 0.001 : name === 'team' ? 0.011 : 0.006), `${name} in ${place.name}, ${lead} ahead: ${end} and ${saved}`);
      assert.ok(Math.abs(parts.start.at + parts.steps.reduce((sum, s) => sum + s.by, 0) - parts.end) < 1e-9);
      many++;
    }
  });
  assert.equal(many, 30 * 5 * 2 * 5 + 18 * 5 * 2);
});

test('ECMWF’s models cannot be taken apart, and neither can a forecast with an input missing', () => {
  const which = { city: 0, lead: 1, evening: true }, inputs = inputsOf(files, 'temperature', 'line', which);
  assert.equal(explain(files, 'temperature', 'ai', which, inputs), null);
  assert.equal(explain(files, 'temperature', 'team', which, inputsOf(files, 'temperature', 'team', which)), null, 'the best model needs what the network said');
  assert.equal(explain(files, 'temperature', 'line', which, inputs.with(0, NaN)), null);
  assert.equal(explain(files, 'temperature', 'ours', { ...which, city: 99 }, inputsOf(files, 'temperature', 'ours', { ...which, city: 99 })), null);
});

for (const id of ['delhi', 'mumbai']) test(`the bench in ${id} gives the league’s own numbers`, () => {
  const n = places.findIndex((p) => p.id === id), open = (of: Columns, folder: string) => readCity(of, new Uint8Array(gunzipSync(file(`${folder}/${id}.bin`))).buffer), city = both(open(about, 'city'), open(others, 'others')), table = league.temperature.replayed.airport;
  for (let lead = 1; lead <= 5; lead++) {
    const b = bench(city, places[n]!, lead), theirs = (name: 'ai' | 'running' | 'team') => table.cities.average[table.forecasters.indexOf(name)]![lead - 1]![n]!;
    assert.equal(b.n, table.cities.n[lead - 1]![n]);
    for (const [mine, name] of [[b.ai, 'ai'], [b.thirty, 'running'], [b.best, 'team'], [b.miss(OURS), 'running']] as const) assert.ok(Math.abs(mine - theirs(name)) < 0.002, `${name}, ${lead} ahead: ${mine} and ${theirs(name)}`);
  }
  // What the fix adds never knows the evening that it is for.
  const { missed, added } = chased(city, places[n]!, 1, 3), run = 900, known = [2, 3, 4].map((back) => missed[run - back]!);
  if (known.every((x) => !Number.isNaN(x))) assert.ok(Math.abs(added[run]! - known.reduce((a, b) => a + b, 0) / 3) < 1e-9);
});
