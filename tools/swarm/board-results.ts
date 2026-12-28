/**
 * Works out what the Board shows, from its records.
 *   npm run board-results -w @nepenthe/swarm-school
 * --from folder    reads the Board's records there, in place of its own
 * --check          writes nothing, and fails if the page's numbers are not what the records say
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { BarRecord } from '../../packages/swarm-school/board/bars.ts';
import { COURSE_GROUPS, courseGroup, crosses, topOf, type CourseRecord } from '../../packages/swarm-school/board/course.ts';
import { endOf, finds, FOOD_GROUPS, foodGroup, paysFair, type FoodRecord } from '../../packages/swarm-school/board/food.ts';
import { LIFE_GROUPS, LIFE_MEASURES, lifeGroup, LIVES, type Life, type LifeMeasure } from '../../packages/swarm-school/board/life.ts';
import { BOARD, groupId, GROUPS, SEEDS, type BoardRecord } from '../../packages/swarm-school/board/plan.ts';
import type { Band, Fed, Middle, Reached, Results, Runs, Side, Two } from '../../packages/swarm-school/board/results.ts';
import { estimate, TIMES } from '../../packages/swarm-school/board/stats.ts';
import type { BrainKind } from '../../packages/swarm-school/core/brain.ts';
import { MAIN, type Method } from '../../packages/swarm-school/core/engine.ts';
import { EXAM, passes } from '../../packages/swarm-school/core/exam.ts';
import { FOOD } from '../../packages/swarm-school/core/food.ts';
import { timesOf } from '../../packages/swarm-school/core/way.ts';
import { HURDLES } from '../../packages/swarm-school/core/hurdles.ts';
import { fingerprint } from '../../packages/swarm-school/core/rng.ts';
import { SPEC } from '../../packages/swarm-school/core/spec.ts';
import { floorName } from '../../packages/swarm-school/zoo/lesson.ts';
import { house } from '../../packages/swarm-school/zoo/house.ts';
import { PLANS, readRecords } from './board.ts';
import { spec } from './record.ts';

const { values: o } = parseArgs({ options: { from: { type: 'string' }, check: { type: 'boolean', default: false }, seeds: { type: 'string', default: String(BOARD.seeds) } } });
const records = readRecords(o.from).filter((r) => r.spec === spec()), seeds = SEEDS.slice(0, Number(o.seeds)), by = new Map(records.map((r) => [`${r.group} ${r.seed}`, r]));
const fed = readRecords<FoodRecord>(PLANS['food']!.home).filter((r) => r.spec === spec({ eats: true })), eater = new Map(fed.map((r) => [`${r.group} ${r.seed}`, r]));
const sent = readRecords<CourseRecord>(PLANS['course']!.home).filter((r) => r.spec === spec({ sees: true })), climber = new Map(sent.map((r) => [`${r.group} ${r.seed}`, r]));
const lived = readRecords<BarRecord>(PLANS['life']!.home).filter((r) => r.spec === spec()), liver = new Map(lived.map((r) => [`${r.group} ${r.seed}`, r]));
const lacks = (of: ReadonlyMap<string, unknown>, groups: readonly { id: string }[]) => groups.flatMap((g) => seeds.map((s) => `${g.id} ${s}`).filter((k) => !of.has(k))), missing = [...lacks(by, GROUPS), ...lacks(eater, FOOD_GROUPS), ...lacks(climber, COURSE_GROUPS), ...lacks(liver, LIFE_GROUPS)];
if (missing.length) { console.error(`${missing.length} runs have no record yet, such as ${missing[0]}. A Board with holes in it is not shown.`); process.exit(1); }

const runsOf = (id: string): BoardRecord[] => seeds.map((s) => by.get(`${id} ${s}`)!), group = (body: string, method?: Method, brain?: BrainKind, n?: number) => runsOf(groupId(body, method, brain, n)), ended = (r: BoardRecord) => ({ upright: last(r.upright), lengths: last(r.lengths) }), good = (runs: readonly BoardRecord[]) => runs.filter((r) => passes(ended(r))).length;
const short = (n: number, places = 3) => Number(n.toFixed(places)), end = (n: number) => (Number.isFinite(n) ? short(n) : null), last = (list: readonly number[]) => list.at(-1)!;
const middle = (...rows: (readonly number[])[]): Middle => { const { mean, low, high } = estimate(rows, TIMES.headline); return { mean: end(mean), low: end(low), high: end(high) }; };
/** One list of values a run becomes a mean and an interval a generation. */
function band(...rows: (readonly (readonly number[])[])[]): Band {
  const at = rows[0]![0]!.map((_, g) => estimate(rows.map((runs) => runs.map((list) => list[g]!)), TIMES.band)), list = (k: 'mean' | 'low' | 'high') => at.map((e) => short(e[k], 2));
  return { mean: list('mean'), low: list('low'), high: list('high') };
}
const reached = (runs: readonly BoardRecord[]): Reached => ({ reached: runs.map((r) => r.reached), generations: middle(runs.map((r) => r.reached ?? Infinity)) });
const each = <T>(of: (id: string) => T): Record<string, T> => Object.fromEntries(house.map(({ id }) => [id, of(id)]));
const two = (runs: readonly BoardRecord[], a: (r: BoardRecord) => number, b: (r: BoardRecord) => number): Two => { const values: Two['values'] = [runs.map(a), runs.map(b)]; return { values, middles: [middle(values[0]), middle(values[1])] }; };
/** The exam of each run's champion at every generation, and of the one it ended with. */
const compare = (method?: Method, brain?: BrainKind): Side => { const runs = each((id) => group(id, method, brain)), ends = (of: readonly BoardRecord[]) => of.map((r) => last(r.lengths)); return { all: middle(...house.map(({ id }) => ends(runs[id]!))), good: good(Object.values(runs).flat()), each: each((id): Runs => ({ band: band(runs[id]!.map((r) => r.lengths)), ends: ends(runs[id]!), middle: middle(ends(runs[id]!)), good: good(runs[id]!) })) }; };

/** What the champions took of one kind of food. */
const took = (runs: readonly FoodRecord[], of: (r: FoodRecord) => number): Fed => { const values = runs.map((r) => short(100 * of(r), 1)); return { values, middle: middle(values), good: runs.filter((r) => of(r) >= FOOD.exam.share).length }; };
/** What the swarms pay for a body length toward food. One that does not go there has no price, and is left out. */
const paid = (runs: readonly FoodRecord[], side: 0 | 1): Fed => { const values = runs.flatMap((r) => r.price[side] ?? []).map((n) => short(n, 2)); return { values, middle: middle(values), good: values.length }; };
const halfway = (all: readonly number[]): number | null => { if (!all.length) return null; const some = [...all].sort((a, b) => a - b), half = some.length >> 1; return short(some.length % 2 ? some[half]! : (some[half - 1]! + some[half]!) / 2, 2); };
const eaters = each((id) => { const runs = seeds.map((s) => eater.get(`${foodGroup(id)} ${s}`)!); return { good: runs.filter((r) => finds(endOf(r))).length, blind: runs.filter((r) => finds(r.blind)).length, reached: runs.map((r) => r.reached), bands: [band(runs.map((r) => r.ahead.map((n) => 100 * n))), band(runs.map((r) => r.behind.map((n) => 100 * n)))], lines: [took(runs, (r) => endOf(r)[0]), took(runs, (r) => endOf(r)[1]), took(runs, (r) => r.blind[0]), took(runs, (r) => r.blind[1])], prices: [paid(runs, 0), paid(runs, 1)], times: halfway(runs.flatMap((r) => timesOf(r.price) ?? [])), fair: runs.filter((r) => paysFair(r.price)).length } satisfies Results['food']['each'][string]; });
/** How high the champions climbed or how low they ducked, in % of their height. */
const { up, under } = HURDLES.good, went = (runs: readonly CourseRecord[], of: (r: CourseRecord) => number, enough: (n: number) => boolean): Fed => { const values = runs.map((r) => short(100 * of(r), 1)); return { values, middle: middle(values), good: runs.filter((r) => enough(of(r))).length }; }, high = (n: number) => n >= up, low = (n: number) => n <= under;
const climbers = each((id) => { const runs = seeds.map((s) => climber.get(`${courseGroup(id)} ${s}`)!); return { good: runs.filter((r) => crosses(topOf(r))).length, reached: runs.map((r) => r.reached), bands: [band(runs.map((r) => r.climbs.map((n) => 100 * n))), band(runs.map((r) => r.ducks.map((n) => 100 * n)))], lines: [went(runs, (r) => topOf(r)[0], high), went(runs, (r) => topOf(r)[1], low), went(runs, (r) => r.walked[0], high), went(runs, (r) => r.walked[1], low)] } satisfies Results['course']['each'][string]; });
/** What the last champions have over others of the same seeds, for how high they climb and how low they duck. */
const over = (than: (r: CourseRecord) => CourseRecord['shut']): [Middle, Middle] => { const by = (k: 0 | 1) => middle(...house.map(({ id }) => seeds.map((s) => { const r = climber.get(`${courseGroup(id)} ${s}`)!; return short(100 * (topOf(r)[k] - than(r)[k]), 1); }))); return [by(0), by(1)]; };
/** What a life like an animal's changes. A champion that went nowhere has no energy per distance. */
const LIFE: Record<LifeMeasure, (r: BarRecord) => number | null> = { lengths: (r) => r.exam.lengths, air: (r) => short(100 * r.gait.air, 1), cost: (r) => r.gait.cost, jolt: (r) => r.gait.jolt }, lifeOf = (id: string, life: Life) => seeds.map((s) => liver.get(`${lifeGroup(id, life)} ${s}`)!), inBoth = <T>(of: (life: Life) => T) => Object.fromEntries(LIVES.map((life) => [life, of(life)])) as Record<Life, T>, byMeasure = <T>(of: (m: LifeMeasure) => T) => Object.fromEntries(LIFE_MEASURES.map((m) => [m, of(m)])) as Record<LifeMeasure, T>, ends = (runs: readonly BarRecord[], m: LifeMeasure) => runs.map((r) => LIFE[m](r) ?? Infinity), walkers = (runs: readonly BarRecord[]) => runs.filter((r) => passes(r.exam)).length;
const everyRun = [...records, ...fed, ...sent, ...lived], total = (k: 'good' | 'blind') => Object.values(eaters).reduce((sum, e) => sum + e[k], 0);
const own = compare(), main = each((id) => group(id)), pooled = (of: (r: BoardRecord) => number) => middle(...house.map(({ id }) => main[id]!.map(of))), worst = records.reduce((a, b) => (b.clamped > a.clamped ? b : a));
const results: Results = {
  v: 2, spec: spec(), from: fingerprint(everyRun.map((r) => r.hash).join(' ')), recorded: new Date().toISOString().slice(0, 10), runs: everyRun.length, onGithub: everyRun.filter((r) => r.on === 'github').length, hours: short(everyRun.reduce((sum, r) => sum + r.seconds, 0) / 3600, 1), node: [...new Set(everyRun.map((r) => r.node))].sort(),
  twin: each((id) => { const made = main[id]!.filter((r) => r.on === 'github'), steps = (BOARD.n * SPEC.world.episode + EXAM.starts * EXAM.steps) * (BOARD.generations + BOARD.floors.length * BOARD.relearn); return made.length ? Math.round((made.length * steps) / made.reduce((sum, r) => sum + r.seconds, 0)) : null; }),
  seeds: [...seeds], n: BOARD.n, generations: BOARD.generations, relearn: BOARD.relearn, creatures: house.map(({ id, name }) => ({ id, name })),
  learning: each((id) => reached(main[id]!)),
  rivals: { ars: own, es: compare('es'), random: compare('random') },
  brains: { network: own, 'one-layer': compare(MAIN, 'one-layer'), 'no-metronome': compare(MAIN, 'no-metronome') },
  sizes: Object.fromEntries(BOARD.sizedOn.map((id) => [id, Object.fromEntries([...BOARD.sizes, { n: BOARD.n, generations: BOARD.generations }].sort((a, b) => a.n - b.n).map(({ n, generations }) => { const runs = group(id, MAIN, 'network', n); return [String(n), { ...reached(runs), steps: middle(runs.map((r) => ((r.reached ?? Infinity) * n * SPEC.world.episode) / 1e6)), most: generations }]; }))])),
  floors: { flat: pooled((r) => last(r.lengths)), each: Object.fromEntries(BOARD.floors.map((floor) => { const f = floorName(floor), before = (r: BoardRecord) => r.floors![f]![0]!, after = (r: BoardRecord) => last(r.floors![f]!); return [f, { before: pooled(before), after: pooled(after), each: each((id) => ({ ...two(main[id]!, before, after), band: band(main[id]!.map((r) => r.floors![f]!)) })) }]; })) },
  champion: { champion: pooled((r) => last(r.champion)), median: pooled((r) => last(r.median)), each: each((id) => ({ ...two(main[id]!, (r) => last(r.champion), (r) => last(r.median)), bands: [band(main[id]!.map((r) => r.champion)), band(main[id]!.map((r) => r.median))] })) },
  shrink: { full: pooled((r) => last(r.lengths)), eight: pooled((r) => r.eight!.lengths), change: pooled((r) => r.eight!.lengths - last(r.lengths)), each: each((id) => two(main[id]!, (r) => last(r.lengths), (r) => r.eight!.lengths)) },
  food: { generations: FOOD.lesson.generations, practice: FOOD.practice.generations, good: total('good'), blind: total('blind'), each: eaters },
  course: { generations: HURDLES.lesson.generations, walks: HURDLES.lesson.walks, good: Object.values(climbers).reduce((n, c) => n + c.good, 0), gain: over((r) => r.walked), eyes: over((r) => r.shut), each: climbers },
  lives: { good: inBoth((life) => walkers(house.flatMap(({ id }) => lifeOf(id, life)))), all: inBoth((life) => byMeasure((m) => middle(...house.map(({ id }) => ends(lifeOf(id, life), m))))), each: each((id) => inBoth((life) => { const runs = lifeOf(id, life); return { good: walkers(runs), of: byMeasure((m) => ({ values: runs.map(LIFE[m]), middle: middle(ends(runs, m)) })) }; })) },
  mostClamped: { share: worst.clamped, group: worst.group, seed: worst.seed },
};
const file = new URL('../../packages/swarm-school/board/results.json', import.meta.url), text = (r: Results) => `${JSON.stringify(r)}\n`;
if (o.check) {
  const was = readFileSync(file, 'utf8'), same = text({ ...results, recorded: (JSON.parse(was) as Results).recorded }) === was;
  console.log(same ? 'The page shows what the records say.' : 'The page\'s numbers are not what the records say. Run npm run board-results.'); process.exit(same ? 0 : 1);
}
writeFileSync(file, text(results));
const say = ({ mean, low, high }: Middle) => `${mean?.toFixed(2) ?? 'never'} (${low?.toFixed(2) ?? 'never'} to ${high?.toFixed(2) ?? 'never'})`;
console.log(`${results.runs} runs, ${results.onGithub} of them made on GitHub, ${results.hours} hours of one core. ${(text(results).length / 1000).toFixed(0)} KB.`);
for (const { id, name } of results.creatures) console.log(`${name}: a good walker at generation ${say(results.learning[id]!.generations)}, and at the end in ${results.rivals[MAIN]!.each[id]!.good} of ${seeds.length} runs`);
for (const [k, v] of Object.entries(results.rivals)) console.log(`${k}: ${say(v.all)} body lengths, ${v.good} good walkers of ${house.length * seeds.length}`);
for (const [k, v] of Object.entries(results.brains)) console.log(`${k}: ${say(v.all)} body lengths, ${v.good} good walkers of ${house.length * seeds.length}`);
for (const [id, of] of Object.entries(results.sizes)) for (const [n, v] of Object.entries(of)) console.log(`${id}, ${n} creatures: ${say(v.steps)} million creature-steps, generation ${say(v.generations)}`);
console.log(`flat: ${say(results.floors.flat)}`); for (const [k, v] of Object.entries(results.floors.each)) console.log(`${k}: ${say(v.before)}, then ${say(v.after)}`);
console.log(`champion ${say(results.champion.champion)}, middle of the swarm ${say(results.champion.median)}`); console.log(`8 bits: ${say(results.shrink.eight)} against ${say(results.shrink.full)}, a change of ${say(results.shrink.change)}`);
for (const { id, name } of results.creatures) { const { good, blind, lines: [ahead, behind] } = results.food.each[id]!; console.log(`${name}, with food: ${good} of ${seeds.length} find it, and ${blind} with a blindfold on. Ahead ${say(ahead.middle)}%, behind ${say(behind.middle)}%`); }
for (const { id, name } of results.creatures) { const { good, lines: [climbs, ducks, climbsWalked, ducksWalked] } = results.course.each[id]!; console.log(`${name}, on a course: ${good} of ${seeds.length} are good at it. It climbs ${say(climbs.middle)}% and ducks to ${say(ducks.middle)}%, and without a course ${say(climbsWalked.middle)}% and ${say(ducksWalked.middle)}%`); }
for (const life of LIVES) console.log(`${life}: ${results.lives.good[life]} good walkers, ${LIFE_MEASURES.map((m) => `${m} ${say(results.lives.all[life][m])}`).join(', ')}`);
for (const [what, [climbs, ducks]] of [['The course', results.course.gain], ['Open eyes', results.course.eyes]] as const) console.log(`${what} adds ${say(climbs)} to how high they climb, and ${say(ducks)} to how low they duck, in % of their height`);
console.log(`The most at the speed limit: ${(100 * worst.clamped).toFixed(2)}%, ${worst.group} ${worst.seed}`);
