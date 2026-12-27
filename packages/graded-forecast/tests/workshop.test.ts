import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { FEATURES, told, type Feature, type Site } from '../core/features.ts';
import { knownAfter } from '../core/running.ts';
import { readCity, SLOTS, WEATHER, type City } from '../core/pack.ts';
import { averageOf, Workshop, type Choice, type Kit, type Marks } from '../core/trial.ts';

// Thirteen real months, as the job packed them.
const file = (name: string) => readFileSync(new URL(`fixture/${name}`, import.meta.url)), sites = JSON.parse(readFileSync(new URL('../places.json', import.meta.url), 'utf8')) as Site[];
const kit = JSON.parse(file('workshop.json').toString()) as Kit, bytes = new Uint8Array(gunzipSync(file('workshop.bin'))).buffer, workshop = new Workshop(kit, bytes, sites);
const run = (choice: Choice): Marks => { const steps = workshop.try(choice); for (;;) { const { done, value } = steps.next(); if (done) return value; } };
const practice = (choice: Choice) => averageOf(run(choice).practice), all = Object.keys(FEATURES) as Feature[];

test('no feature changes when everything that was not known yet is changed', () => {
  const whole = readCity({ ...kit, columns: sites.flatMap((_, n) => kit.columns.map(([name, by]): [string, number] => [`${n} ${name}`, by])) }, bytes), cut = 200;
  const cities = (from: (n: number, slot: number) => number): City[] => sites.map((_, n) => ({ ...whole, column: (name) => { const slot = SLOTS.findIndex((s) => name === `airport_${s}`), was = whole.column(`${n} ${name}`); return slot < 0 ? was : was.map((x, day) => (day >= from(n, slot) ? 60 - x : x)); } }));
  // On the day of the run a reading is known only where and when it comes in at once.
  const [was, now] = [cities(() => Infinity), cities((n, slot) => cut - knownAfter(sites[n]!, SLOTS[slot]!) + 1)].map((c) => told(c, sites, WEATHER, () => 0.5)) as [ReturnType<typeof told>, ReturnType<typeof told>];
  let known = 0;
  for (const name of new Set(all.flatMap((f): readonly string[] => FEATURES[f]))) {
    const [a, b] = [was.column(name), now.column(name)];
    let changed = 0;
    for (let n = 0; n < sites.length; n++) for (let s = 0; s < 2; s++) {
      const i = (n * was.days + cut) * 2 + s, later = i + 40;
      assert.ok(Object.is(a[i], b[i]), `${name} in city ${n}: ${a[i]} and ${b[i]}`);
      if (!Number.isNaN(a[i]!)) known++;
      if (!Object.is(a[later], b[later])) changed++;
    }
    if (['lag_1', 'week', 'month', 'fading', 'neighbours', 'jump'].includes(name)) assert.ok(changed > 30, `${name} should hear of it in the end`);
  }
  assert.ok(known > 1000);
});

test('every try is graded on the same forecasts, and learns nothing from the days that it is graded on', () => {
  const tries = [run({ learner: 'line', models: ['gfs'], features: ['lag_1'] }), run({ learner: 'line', models: WEATHER, features: ['week', 'place'] })], raw = workshop.raw('ai');
  for (const { practice: p, exam } of [...tries, ...tries.map((t) => t.plain)]) assert.deepEqual([p.count, exam.count], [raw.practice.count, raw.exam.count]);
  const first = (count: Float64Array) => count.findIndex((n) => n > 0);
  assert.ok(first(raw.practice.count) < first(raw.exam.count));
});

test('what is learned beats the plain average, the same choice gives the same marks, and a roll of the dice is no help', () => {
  const good: Choice = { learner: 'line', models: WEATHER, features: ['week', 'month', 'place', 'apart'] }, plain = averageOf(workshop.raw('average').practice);
  assert.ok(practice(good) < plain - 0.1, `${practice(good)} against ${plain}`);
  assert.equal(practice(good), practice(good));
  assert.ok(practice({ ...good, features: ['dice'] }) > plain - 0.1);
});

for (const learner of ['trees', 'net'] as const) test(`the ${learner} learn from every feature`, () => {
  const marks = run({ learner, models: WEATHER, features: all });
  assert.ok(marks.learned > 5000 && averageOf(marks.practice) < averageOf(marks.plain.practice) - 0.1, `${averageOf(marks.practice)} against ${averageOf(marks.plain.practice)}`);
});
