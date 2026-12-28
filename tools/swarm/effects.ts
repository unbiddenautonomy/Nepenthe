/**
 * Works out what each bar does to each creature, from the runs behind the bars.
 *   npm run effects -w @nepenthe/swarm-school
 * --check          writes nothing, and fails if the page's numbers are not what the records say
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BAR_SEEDS, barGroup, type BarRecord } from '../../packages/swarm-school/board/bars.ts';
import { MEASURES, type Bar, type Effects, type Measure, type Stop } from '../../packages/swarm-school/board/effects.ts';
import { estimate, TIMES } from '../../packages/swarm-school/board/stats.ts';
import { passes } from '../../packages/swarm-school/core/exam.ts';
import { fingerprint } from '../../packages/swarm-school/core/rng.ts';
import { STOPS } from '../../packages/swarm-school/core/world.ts';
import { house, likeAnAnimal } from '../../packages/swarm-school/zoo/house.ts';
import { PLANS, readRecords } from './board.ts';
import { spec } from './record.ts';

const { values: { check } } = parseArgs({ options: { check: { type: 'boolean', default: false } } });
const records = new Map(readRecords<BarRecord>(PLANS['bars']!.home).filter((r) => r.spec === spec()).map((r) => [`${r.group} ${r.seed}`, r])), round = (n: number, places: number) => Number(n.toFixed(places));
const OF: Record<Measure, (r: BarRecord) => number | null> = { lengths: (r) => round(r.exam.lengths, 1), cost: (r) => (r.gait.cost === null ? null : round(r.gait.cost, 2)), air: (r) => round(100 * r.gait.air, 0) };
function stopOf(id: string, bar: Bar, stop: unknown): Stop {
  const group = barGroup(id, { ...likeAnAnimal(id), [bar]: stop }), runs = BAR_SEEDS.map((seed) => { const run = records.get(`${group} ${seed}`); if (!run) throw new Error(`${group} ${seed} has no record yet. A bar with holes in it is not shown.`); return run; });
  const of = (measure: Measure) => { const values = runs.map(OF[measure]), { mean, low, high } = estimate([values.map((n) => n ?? Infinity)], TIMES.band), end = (n: number) => (Number.isFinite(n) ? round(n, 2) : null); return { values, middle: { mean: end(mean), low: end(low), high: end(high) } }; };
  return { good: runs.filter((r) => passes(r.exam)).length, lengths: of('lengths'), cost: of('cost'), air: of('air') };
}
const bars = Object.keys(STOPS) as Bar[], effects: Effects = {
  v: 1, spec: spec(), from: fingerprint([...records.values()].map((r) => r.hash).join(' ')), runs: records.size, seeds: BAR_SEEDS.length,
  each: Object.fromEntries(house.map(({ id }) => [id, Object.fromEntries(bars.map((bar) => [bar, STOPS[bar].map((stop) => stopOf(id, bar, stop))])) as Record<Bar, Stop[]>])),
};
const file = new URL('../../packages/swarm-school/board/effects.json', import.meta.url), text = `${JSON.stringify(effects)}\n`;
if (check) {
  const same = readFileSync(file, 'utf8') === text; console.log(same ? 'The page shows what the runs behind the bars say.' : 'The page\'s numbers are not what the runs behind the bars say. Run npm run effects.'); process.exit(same ? 0 : 1);
}
writeFileSync(file, text);
for (const { id, name } of house) for (const bar of bars) console.log(`${name}, ${bar}: ${STOPS[bar].map((stop, i) => { const s = effects.each[id]![bar][i]!; return `${stop ?? 'endless'} ${s.good} good, ${MEASURES.map((m) => s[m].middle.mean).join(' ')}`; }).join(' | ')}`);
console.log(`${effects.runs} runs, ${(text.length / 1000).toFixed(0)} KB.`);
