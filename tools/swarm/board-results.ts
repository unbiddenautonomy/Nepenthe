/**
 * Works out what the Board shows, from its records.
 *   npm run board-results -w @nepenthe/swarm-school
 * --from folder    reads the records there, in place of the Board's own
 * --check          writes nothing, and fails if the page's numbers are not what the records say
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BOARD, GROUPS, SEEDS, type BoardRecord } from '../../packages/swarm-school/board/plan.ts';
import type { Band, Middle, Reached, Results, Runs, Two } from '../../packages/swarm-school/board/results.ts';
import { estimate, TIMES } from '../../packages/swarm-school/board/stats.ts';
import { fingerprint } from '../../packages/swarm-school/core/rng.ts';
import { SPEC } from '../../packages/swarm-school/core/spec.ts';
import { floorName } from '../../packages/swarm-school/zoo/lesson.ts';
import { drawn } from '../../packages/swarm-school/zoo/house.ts';
import { readRecords } from './board.ts';
import { spec } from './record.ts';

const { values: o } = parseArgs({ options: { from: { type: 'string' }, check: { type: 'boolean', default: false }, seeds: { type: 'string', default: String(BOARD.seeds) } } });
const records = readRecords(o.from).filter((r) => r.spec === spec()), seeds = SEEDS.slice(0, Number(o.seeds)), by = new Map(records.map((r) => [`${r.group} ${r.seed}`, r]));
const missing = GROUPS.flatMap((g) => seeds.filter((s) => !by.has(`${g.id} ${s}`)).map((s) => `${g.id} ${s}`));
if (missing.length) { console.error(`${missing.length} runs have no record yet, such as ${missing[0]}. A Board with holes in it is not shown.`); process.exit(1); }

const runsOf = (id: string): BoardRecord[] => seeds.map((s) => by.get(`${id} ${s}`)!), group = (body: string, method = 'es', brain = 'network', n: number = BOARD.n) => runsOf([body, method, brain, n].join('_'));
const short = (n: number, places = 3) => Number(n.toFixed(places)), end = (n: number) => (Number.isFinite(n) ? short(n) : null), last = (list: readonly number[]) => list.at(-1)!;
const middle = (...rows: (readonly number[])[]): Middle => { const { mean, low, high } = estimate(rows, TIMES.headline); return { mean: end(mean), low: end(low), high: end(high) }; };
/** One list of values a run becomes a mean and an interval a generation. */
function band(...rows: (readonly (readonly number[])[])[]): Band {
  const at = rows[0]![0]!.map((_, g) => estimate(rows.map((runs) => runs.map((list) => list[g]!)), TIMES.band)), list = (k: 'mean' | 'low' | 'high') => at.map((e) => short(e[k], 2));
  return { mean: list('mean'), low: list('low'), high: list('high') };
}
const reached = (runs: readonly BoardRecord[]): Reached => ({ reached: runs.map((r) => r.reached), generations: middle(runs.map((r) => r.reached ?? Infinity)) });
const each = <T>(of: (id: string) => T): Record<string, T> => Object.fromEntries(drawn.map(({ id }) => [id, of(id)]));
const two = (runs: readonly BoardRecord[], a: (r: BoardRecord) => number, b: (r: BoardRecord) => number): Two => { const values: Two['values'] = [runs.map(a), runs.map(b)]; return { values, middles: [middle(values[0]), middle(values[1])] }; };
/** The champion of each run at every generation, and the one it ended with. */
const compare = (method: string, brain: string) => ({ all: middle(...drawn.map(({ id }) => group(id, method, brain).map((r) => r.last.score))), each: each((id): Runs => { const runs = group(id, method, brain), ends = runs.map((r) => r.last.score); return { band: band(runs.map((r) => r.champion)), ends, middle: middle(ends) }; }) });

const strategy = compare('es', 'network'), main = each((id) => group(id)), pooled = (of: (r: BoardRecord) => number) => middle(...drawn.map(({ id }) => main[id]!.map(of))), worst = records.reduce((a, b) => (b.last.clamped > a.last.clamped ? b : a));
const results: Results = {
  v: 1, spec: spec(), from: fingerprint(records.map((r) => r.hash).join(' ')), recorded: new Date().toISOString().slice(0, 10), runs: records.length, onGithub: records.filter((r) => r.on === 'github').length, hours: short(records.reduce((sum, r) => sum + r.seconds, 0) / 3600, 1), node: [...new Set(records.map((r) => r.node))].sort(),
  twin: each((id) => { const made = main[id]!.filter((r) => r.on === 'github'), steps = BOARD.n * SPEC.world.episode * (BOARD.generations + BOARD.floors.length * BOARD.relearn); return made.length ? Math.round((made.length * steps) / made.reduce((sum, r) => sum + r.seconds, 0)) : null; }),
  seeds: [...seeds], n: BOARD.n, generations: BOARD.generations, relearn: BOARD.relearn, creatures: drawn.map(({ id, name }) => ({ id, name })),
  learning: each((id) => ({ ...reached(main[id]!), band: band(main[id]!.map((r) => r.median)) })),
  rivals: { es: strategy, ars: compare('ars', 'one-layer'), random: compare('random', 'network') },
  brains: { network: strategy, 'one-layer': compare('es', 'one-layer'), 'no-metronome': compare('es', 'no-metronome') },
  sizes: Object.fromEntries(BOARD.sizedOn.map((id) => [id, Object.fromEntries([...BOARD.sizes, { n: BOARD.n, generations: BOARD.generations }].sort((a, b) => a.n - b.n).map(({ n, generations }) => { const runs = group(id, 'es', 'network', n); return [String(n), { ...reached(runs), steps: middle(runs.map((r) => ((r.reached ?? Infinity) * n * SPEC.world.episode) / 1e6)), most: generations }]; }))])),
  floors: { flat: pooled((r) => r.last.score), each: Object.fromEntries(BOARD.floors.map((floor) => { const f = floorName(floor), before = (r: BoardRecord) => r.floors![f]![0]!, after = (r: BoardRecord) => last(r.floors![f]!); return [f, { before: pooled(before), after: pooled(after), each: each((id) => ({ ...two(main[id]!, before, after), band: band(main[id]!.map((r) => r.floors![f]!)) })) }]; })) },
  champion: { champion: pooled((r) => last(r.champion)), median: pooled((r) => last(r.median)), each: each((id) => two(main[id]!, (r) => last(r.champion), (r) => last(r.median))) },
  shrink: { full: pooled((r) => r.last.score), eight: pooled((r) => r.eight!), change: pooled((r) => r.eight! - r.last.score), each: each((id) => two(main[id]!, (r) => r.last.score, (r) => r.eight!)) },
  mostClamped: { share: worst.last.clamped, group: worst.group, seed: worst.seed },
};
const file = new URL('../../packages/swarm-school/board/results.json', import.meta.url), text = (r: Results) => `${JSON.stringify(r)}\n`;
if (o.check) {
  const was = readFileSync(file, 'utf8'), same = text({ ...results, recorded: (JSON.parse(was) as Results).recorded }) === was;
  console.log(same ? 'The page shows what the records say.' : 'The page\'s numbers are not what the records say. Run npm run board-results.'); process.exit(same ? 0 : 1);
}
writeFileSync(file, text(results));
const say = ({ mean, low, high }: Middle) => `${mean?.toFixed(2) ?? 'never'} (${low?.toFixed(2) ?? 'never'} to ${high?.toFixed(2) ?? 'never'})`;
console.log(`${results.runs} runs, ${results.onGithub} of them made on GitHub, ${results.hours} hours of one core. ${(text(results).length / 1000).toFixed(0)} KB.`);
for (const { id, name } of results.creatures) console.log(`${name}: half the swarm walks at generation ${say(results.learning[id]!.generations)}, and ${results.learning[id]!.reached.filter((g) => g === null).length} of ${seeds.length} never did`);
for (const [k, v] of Object.entries(results.rivals)) console.log(`${k}: ${say(v.all)} body lengths`);
for (const [k, v] of Object.entries(results.brains)) console.log(`${k}: ${say(v.all)} body lengths`);
for (const [id, of] of Object.entries(results.sizes)) for (const [n, v] of Object.entries(of)) console.log(`${id}, ${n} creatures: ${say(v.steps)} million creature-steps, generation ${say(v.generations)}`);
console.log(`flat: ${say(results.floors.flat)}`); for (const [k, v] of Object.entries(results.floors.each)) console.log(`${k}: ${say(v.before)}, then ${say(v.after)}`);
console.log(`champion ${say(results.champion.champion)}, middle of the swarm ${say(results.champion.median)}`); console.log(`8 bits: ${say(results.shrink.eight)} against ${say(results.shrink.full)}, a change of ${say(results.shrink.change)}`);
console.log(`The most at the speed limit: ${(100 * worst.last.clamped).toFixed(2)}%, ${worst.group} ${worst.seed}`);
