/**
 * Holds the page's sums to the job's. The job's own tests call it on a small world:
 * `node tests/same-as-python.ts SITE [ASKS]`. On the real files it takes two seconds.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { ALL_LEADS, pool, rain, row, temperature, type Row } from '../core/score.ts';
import type { Grove } from '../core/explain.ts';
import { told, type Site } from '../core/features.ts';
import { both, readCity, WEATHER, type City, type Columns, type League, type Place, type Table } from '../core/pack.ts';
import { running } from '../core/running.ts';
import { base, shap } from '../core/shap.ts';
import type { Kit } from '../core/trial.ts';
import { vote, type Trees } from '../core/trees.ts';

const [site, asks] = process.argv.slice(2) as [string, string?];
const json = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;
const unpacked = (path: string) => new Uint8Array(gunzipSync(readFileSync(`${site}/${path}`))).buffer;
const about = json<Columns>(`${site}/columns.json`), others = json<Columns>(`${site}/others.json`), league = { ...json<League>(`${site}/league.json`), ...json<Pick<League, 'rain'>>(`${site}/league-rain.json`) }, places = json<(Place & Site)[]>(new URL('../places.json', import.meta.url).pathname);
const cities = places.map((p) => both(readCity(about, unpacked(`city/${p.id}.bin`)), readCity(others, unpacked(`others/${p.id}.bin`))));
const problems: string[] = [];
let looked = 0;
const near = (what: string, mine: number, theirs: number | null | undefined, most: number) => { looked++; if (theirs === null || theirs === undefined || !(Math.abs(mine - theirs) <= most)) problems.push(`${what}: ${mine} here, ${theirs} in Python`); };

function compare(what: string, mine: Row | null, theirs: Table<string>, lead: number) {
  if (!mine) { if (theirs.average[lead - 1]) problems.push(`${what}: nothing here`); return; }
  near(`${what}, how many`, mine.n, theirs.n[lead - 1], 0);
  mine.average.forEach((a, i) => near(`${what}, ${theirs.forecasters[i]}`, a, theirs.average[lead - 1]?.[i], 0.001));
  // The job keeps the gaps that the page shows, and the page works out every one.
  theirs.gaps[lead - 1]?.forEach(([a, b, ...three]) => three.forEach((x, k) => near(`${what}, ${a} less ${b}, ${['gap', 'low', 'high'][k]}`, mine.gaps?.find((g) => g[0] === a && g[1] === b)?.[k + 2] as number, x, 0.001)));
  if (mine.rank?.join() !== theirs.rank[lead - 1]?.join()) problems.push(`${what}: places ${mine.rank} here, ${theirs.rank[lead - 1]} in Python`);
}

for (const lead of ALL_LEADS) {
  for (const judge of ['airport', 'analysis'] as const) {
    const each = cities.map((city, n) => temperature(city, places[n]!, judge, 'replayed', lead));
    compare(`Temperature by the ${judge}, ${lead} ahead`, row(pool(each)), league.temperature.replayed[judge], lead);
    each.forEach((losses, n) => row({ ...losses })?.average.forEach((a, i) => near(`${places[n]!.name} by the ${judge}, ${lead} ahead`, a, league.temperature.replayed[judge].cities.average[i]?.[lead - 1]?.[n], 0.002)));
  }
  const wet = cities.flatMap((city: City, n) => (places[n]!.rain ? [rain(city, places[n]!, 'replayed', lead)] : []));
  compare(`Rain, ${lead} ahead`, row(pool(wet)), league.rain.replayed, lead);
}
if (asks) {
  type Asked = { told: (number | null)[][]; votes: number[]; shap: number[][] };   // the last number of a row of `shap` is the base
  type Made = { names: string[]; at: [city: number, run: number, slot: number][]; values: (number | null)[][] };   // a row of `values` for each of `at`
  const { temperature, rain: wet, grove: large, running: fixed, features } = json<{ temperature: Asked; rain: Asked; grove: Asked; running: Record<string, (number | null)[]>; features: Made }>(asks), trees = json<Trees>(`${site}/trees.json`);
  for (const [what, asked, forest] of [['temperature', temperature, trees.temperature], ['rain', wet, trees.rain], ['the best', large, json<Grove>(`${site}/grove.json`)]] as const) {
    const told = asked.told.map((x) => x.map((v) => v ?? NaN));
    told.forEach((x, i) => near(`The trees for ${what}`, vote(forest, x), asked.votes[i], 0.005));
    asked.shap.forEach((theirs, i) => [...shap(forest, told[i]!), base(forest)].forEach((x, k) => near(`SHAP for ${what}, ${forest.inputs[k] ?? 'the base'}`, x, theirs[k], 0.0001)));
  }
  // The workshop's features, made from its own file.
  const kit = json<Kit>(`${site}/workshop.json`), all = readCity({ ...kit, columns: places.flatMap((_, n) => kit.columns.map(([name, by]): [string, number] => [`${n} ${name}`, by])) }, unpacked('workshop.bin'));
  const made = told(places.map((_, n) => ({ ...all, column: (name) => all.column(`${n} ${name}`) })), places, WEATHER, Math.random);
  features.names.forEach((name, k) => features.at.forEach(([n, r, s], i) => {
    const mine = made.column(name)[(n * made.days + r) * 2 + s]!, theirs = features.values[i]![k];
    if (Number.isNaN(mine) !== (theirs === null)) problems.push(`${name} in ${places[n]!.name}, run ${r}: a hole in one and not in the other`); else if (theirs !== null) near(`${name} in ${places[n]!.name}, run ${r}`, mine, theirs, 0.0011);
  }));
  for (const [id, theirs] of Object.entries(fixed)) {
    const n = places.findIndex((p) => p.id === id);
    running(cities[n]!, places[n]!, 'pm', 3, 30).forEach((x, run) => { if (Number.isNaN(x) !== (theirs[run] === null)) problems.push(`${id}, run ${run}: a hole in one and not in the other`); else if (!Number.isNaN(x)) near(`${id}, 30-day fix`, x, theirs[run], 0.01); });
  }
}
if (problems.length || looked < 500) { console.error(`${problems.length} of ${looked} numbers differ.\n${problems.slice(0, 20).join('\n')}`); process.exit(1); }
console.log(`The page agrees with Python on ${looked} numbers.`);
