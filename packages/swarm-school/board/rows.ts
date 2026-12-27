/** What the Board asks, says and shows, row by row. Every number and every verdict is worked out from the results, and nothing here touches the page. */
import type { BrainKind } from '../core/brain.ts';
import type { Method } from '../core/engine.ts';
import type { Floor } from '../core/ground.ts';
import { SPEC } from '../core/spec.ts';
import { floorName } from '../zoo/lesson.ts';
import { BOARD } from './plan.ts';
import type { Band, Middle, Results, Two } from './results.ts';

/** One line of a strip chart: a dot for each run, and the middle of them. Null is a run that never got there. */
export interface Strip { name: string; values: readonly (number | null)[]; middle: Middle; series: number }
export interface Strips { title: string; unit: string; places: number; log?: boolean; lines: Strip[] }
/** Bands over the generations. The first value belongs to generation `from`. */
export interface Curve { title: string; from: number; lines: { name: string; series: number; band: Band }[] }
/** A run that the visitor's device can make: one line of the plan, of which a seed is still to be picked. */
export interface Choice { name: string; body: string; method: Method; brain: BrainKind; n: number; generations: number; untilHalfWalks: boolean; floor?: Floor }
/** What such a run came to. */
export interface Ran {
  engine: 'gpu' | 'cpu'; seed: number;
  /** On this device: the whole run, and until half the swarm walked. */
  seconds: number; untilWalked: number;
  champion: number[]; median: number[]; reached: number | null;
  /** The last champion alone on the flat, the same with 8 bits a number, and on the other floor: before, after each generation there, and at the end. */
  last: number; eight: number; after: number[];
}
/** The visitor's run in the row's own terms: curves over the bands, a dot on some of the strips, and what came of it. */
export interface Mine { curves: { name: string; values: readonly number[] }[]; dots: { line: number; value: number | null }[]; says: string }
export interface Row {
  id: string; question: string;
  /** The answer, and what a reader has to know to trust it. */
  says: string; note: string;
  strips(creature: string): Strips; curve?(creature: string, choice: Choice): Curve;
  choices(creature: string): Choice[]; mine(ran: Ran, choice: Choice): Mine;
}

export const num = (n: number, places = 1): string => n.toFixed(places).replace(/^-(?=.*[1-9])/, '−').replace(/^-/, '');
const count = (n: number) => n.toLocaleString('en-GB'), list = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`), start = (text: string) => text[0]!.toUpperCase() + text.slice(1);
const range = ({ low, high }: Middle, places = 1) => `${low === null ? 'never' : num(low, places)} to ${high === null ? 'never' : num(high, places)}`;
/** A mean and its interval. "Never" stands for a middle that includes runs that never got there. */
export const said = (m: Middle, places = 1): string => (m.mean === null ? 'never' : `${num(m.mean, places)} (${range(m, places)})`);
const at = (m: Middle) => m.mean ?? Infinity, overlap = (a: Middle, b: Middle) => (a.low ?? Infinity) <= (b.high ?? Infinity) && (b.low ?? Infinity) <= (a.high ?? Infinity);

/** Who went furthest, and which neighbours are too close to call. */
export function ranking(of: readonly { name: string; middle: Middle }[]): string {
  const [first, ...rest] = of.toSorted((a, b) => at(b.middle) - at(a.middle)), order = [first!, ...rest], close = order.slice(1).flatMap((b, i) => (overlap(order[i]!.middle, b.middle) ? [`${order[i]!.name} and ${b.name}`] : []));
  return `${start(first!.name)} went ${num(at(first!.middle))} body lengths, ${list(rest.map((r) => `${r.name} ${num(at(r.middle))}`))}. ${close.length ? `${start(list(close))} are too close to call, because the intervals overlap.` : 'No two of the intervals overlap.'}`;
}

/** The room teaches by the evolution strategy, so it says so when another method does better at the same price. */
export function owned({ rivals, brains }: Pick<Results, 'rivals' | 'brains'>): string {
  const mine = rivals['es']!.all, best = Object.values(rivals).map((r) => r.all).toSorted((a, b) => at(b) - at(a))[0]!;
  if (best === mine || overlap(best, mine)) return '';
  // Simple random search has a brain of one layer. The evolution strategy was given one too, which tells the two apart.
  const same = brains['one-layer']!.all, because = best === rivals['ars']?.all && !overlap(same, best) ? ` The brain is not the reason: with the one-layer brain that simple random search has, the evolution strategy goes ${num(at(same))}.` : '';
  return ` This room teaches by the evolution strategy, so its own method is not the best one here.${because}`;
}

const METHODS = { es: 'the evolution strategy', ars: 'simple random search', random: 'blind guessing' } as const satisfies Record<Method, string>;
const BRAINS = { network: 'the network', 'one-layer': 'the one-layer brain', 'no-metronome': 'the network without its metronome' } as const satisfies Record<BrainKind, string>;
const FLOORS: Record<string, string> = Object.fromEntries(BOARD.floors.map((f) => [floorName(f), f.kind === 'tilt' ? `${Math.abs(f.degrees)} degrees ${f.degrees > 0 ? 'up' : 'down'}` : { steps: 'steps', gap: 'a gap', ice: 'an ice patch' }[f.kind]]));
const usual = { method: 'es', brain: 'network', n: BOARD.n, generations: BOARD.generations, untilHalfWalks: false } as const, millions = (n: number, generations: number) => (n * generations * SPEC.world.episode) / 1e6;

export function rowsOf(results: Results): Row[] {
  const { creatures, seeds } = results, named = (id: string) => `the ${creatures.find((c) => c.id === id)!.name.toLowerCase()}`, all = seeds.length * creatures.length;
  const on = ({ engine }: Ran) => (engine === 'gpu' ? 'On this device\'s GPU' : 'On this device\'s processor');
  /** The same seed on the Board. A GPU may round the last digit another way, and then the two runs part. */
  const beside = (mine: number | null, was: number | null | undefined, ran: Ran, unit: string, places: number) => {
    if (was === undefined) return '';
    const say = (n: number | null) => (n === null ? `never got there` : unit.replace('%', num(n, places))), same = mine === was;
    return ` The recorded run of the same seed ${say(was)}${same ? ', the same.' : `.${ran.engine === 'gpu' ? ' A GPU may round the last digit of a number another way, and a run that differs once goes its own way from there.' : ''}`}`;
  };
  const seedsAt = (ran: Ran, of: readonly (number | null)[]) => of[seeds.indexOf(ran.seed)], two = (title: string, unit: string, names: readonly [string, string], { values, middles }: Two, series: readonly [number, number]): Strips => ({ title, unit, places: 1, lines: names.map((name, i) => ({ name, values: values[i]!, middle: middles[i]!, series: series[i]! })) });
  /** Three methods or three brains at the same price. */
  const contest = <K extends string>(id: string, question: string, note: string, names: Record<K, string>, of: Record<string, Results['rivals'][string]>, setup: (key: K) => Partial<Choice>, more = ''): Row => {
    const keys = Object.keys(names) as K[];
    return {
      id, question, note: `${note} The table takes the champion that the last generation left behind, which is one step on from the end of the curve.`, says: `${ranking(keys.map((k) => ({ name: names[k], middle: of[k]!.all })))}${more}`,
      strips: (creature) => ({ title: `${start(named(creature))}'s champion at the end of the run`, unit: 'body lengths', places: 1, lines: keys.map((k, i) => ({ name: start(names[k]), values: of[k]!.each[creature]!.ends, middle: of[k]!.each[creature]!.middle, series: i })) }),
      curve: (creature) => ({ title: `${start(named(creature))}'s champion, generation by generation`, from: 1, lines: keys.map((k, i) => ({ name: start(names[k]), series: i, band: of[k]!.each[creature]!.band })) }),
      choices: (body) => keys.map((k) => ({ ...usual, name: start(names[k]), body, ...setup(k) })),
      mine: (ran, choice) => { const line = keys.findIndex((k) => { const s = setup(k); return (s.method ?? 'es') === choice.method && (s.brain ?? 'network') === choice.brain; }); return { curves: [{ name: 'This device', values: ran.champion }], dots: [{ line, value: ran.last }], says: `${on(ran)}, ${names[keys[line]!]} went ${num(ran.last)} body lengths after ${count(millions(choice.n, choice.generations))} million creature-steps and ${num(ran.seconds, 0)} seconds.${beside(ran.last, seedsAt(ran, of[keys[line]!]!.each[choice.body]!.ends), ran, 'went %', 3)}` }; },
    };
  };

  const quick = creatures.map(({ id }) => ({ id, ...results.learning[id]! })).sort((a, b) => at(a.generations) - at(b.generations)), never = quick.reduce((n, c) => n + c.reached.filter((g) => g === null).length, 0);
  const sized = (creature: string) => (results.sizes[creature] ? creature : Object.keys(results.sizes)[0]!), swarms = Object.keys(results.sizes[sized('')]!).map(Number).sort((a, b) => a - b);
  const cheapest = Object.entries(results.sizes).map(([id, of]) => { const by = (k: 'steps' | 'generations') => swarms.toSorted((a, b) => at(of[a]![k]) - at(of[b]![k]))[0]!, cheap = by('steps'), fast = by('generations'); return `For ${named(id)}, a swarm of ${count(cheap)} needs the fewest creature-steps until half of it walks, ${num(at(of[cheap]!.steps))} million, and a swarm of ${count(fast)} the fewest generations, ${num(at(of[fast]!.generations), 0)}.`; });
  const { floors, champion, shrink } = results, hardest = Object.entries(floors.each).sort(([, a], [, b]) => at(a.before) - at(b.before)), kept = at(champion.median) / at(champion.champion), sure = Number(num(shrink.change.low ?? 0, 2).replace('−', '-')) > 0 || Number(num(shrink.change.high ?? 0, 2).replace('−', '-')) < 0;
  return [
    {
      id: 'learning', question: 'How soon does it walk?',
      says: `Half of ${count(BOARD.n)} creatures walk after ${num(at(quick[0]!.generations), 0)} generations for ${named(quick[0]!.id)}, the quickest, and after ${num(at(quick.at(-1)!.generations), 0)} for ${named(quick.at(-1)!.id)}, the slowest. ${never ? `In ${never} of ${all} runs they never did within ${BOARD.generations} generations.` : `They did in every one of ${all} runs.`}`,
      note: `Walking means moving ${SPEC.walk} body lengths in ${SPEC.world.episode * SPEC.world.dt} seconds.`,
      strips: () => ({ title: 'Generations until half the swarm walks', unit: 'generations', places: 0, lines: creatures.map(({ id, name }) => ({ name, values: results.learning[id]!.reached, middle: results.learning[id]!.generations, series: 0 })) }),
      curve: (creature) => ({ title: `${start(named(creature))}: the middle of the swarm, generation by generation`, from: 1, lines: [{ name: 'The middle of the swarm', series: 0, band: results.learning[creature]!.band }] }),
      choices: (body) => [{ ...usual, name: start(named(body)), body, untilHalfWalks: true }],
      mine: (ran, { body }) => ({ curves: [{ name: 'This device', values: ran.median }], dots: [{ line: creatures.findIndex((c) => c.id === body), value: ran.reached }], says: `${on(ran)}, ${ran.reached === null ? `half the swarm never walked in ${BOARD.generations} generations` : `half the swarm walked after ${ran.reached} generations and ${num(ran.untilWalked, 0)} seconds`}.${beside(ran.reached, seedsAt(ran, results.learning[body]!.reached), ran, 'took %', 0)}` }),
    },
    contest('rivals', 'Does it beat its rivals?', `Each spends the same ${count(millions(BOARD.n, BOARD.generations))} million creature-steps a run. Simple random search is the V1-t form of its paper, which has a brain of one layer and leaves its inputs as they are. Blind guessing keeps the best of all the brains it has tried.`, METHODS, results.rivals, (method) => (method === 'ars' ? { method, brain: 'one-layer' } : { method }), owned(results)),
    contest('brains', 'Does the brain matter?', `All three learn by the evolution strategy. The network has ${SPEC.brain.hidden} cells between what it feels and its muscles, and the one-layer brain has none. The metronome is a steady beat that the brain can hear.`, BRAINS, results.brains, (brain) => ({ brain })),
    {
      id: 'sizes', question: 'How large should a swarm be?', says: cheapest.join(' '), note: `A creature-step is one creature for ${SPEC.world.dt * 1000} thousandths of a second. A processor pays for each one, and a GPU works out thousands at a time, so there a large swarm costs less time than its creature-steps say.`,
      strips: (creature) => ({ title: `${start(named(sized(creature)))}: millions of creature-steps until half the swarm walks`, unit: 'millions', places: 1, log: true, lines: swarms.map((n) => { const of = results.sizes[sized(creature)]![n]!; return { name: `${count(n)} creatures`, values: of.reached.map((g) => (g === null ? null : millions(n, g))), middle: of.steps, series: 0 }; }) }),
      choices: (creature) => swarms.map((n) => ({ ...usual, name: `${count(n)} creatures`, body: sized(creature), n, generations: results.sizes[sized(creature)]![n]!.most, untilHalfWalks: true })),
      mine: (ran, { body, n }) => ({ curves: [], dots: [{ line: swarms.indexOf(n), value: ran.reached === null ? null : millions(n, ran.reached) }], says: `${on(ran)}, ${ran.reached === null ? `half of ${count(n)} creatures never walked` : `half of ${count(n)} creatures walked after ${num(millions(n, ran.reached))} million creature-steps and ${num(ran.untilWalked, 0)} seconds`}.${beside(ran.reached, seedsAt(ran, results.sizes[body]![n]!.reached), ran, 'took % generations', 0)}` }),
    },
    {
      id: 'floors', question: 'Does it cope with a floor it has never met?',
      says: `On the flat the champions go ${num(at(floors.flat))} body lengths. On other floors the same brains go ${list(hardest.map(([f, v]) => `${num(at(v.before))} on ${FLOORS[f]}`))}. After ${BOARD.relearn} more generations there, they go ${list(hardest.map(([f, v]) => `${num(at(v.after))} on ${FLOORS[f]}`))}.`,
      note: 'Every champion here learned on the flat alone.',
      strips: (creature) => ({ title: `${start(named(creature))}'s champions of the flat, at once and after ${BOARD.relearn} more generations there`, unit: 'body lengths', places: 1, lines: BOARD.floors.flatMap((floor) => { const f = floorName(floor), { values, middles } = floors.each[f]!.each[creature]!; return [{ name: `${start(FLOORS[f]!)}, at once`, values: values[0], middle: middles[0], series: 1 }, { name: `${start(FLOORS[f]!)}, later`, values: values[1], middle: middles[1], series: 0 }]; }) }),
      curve: (creature, { floor }) => ({ title: `${start(named(creature))}'s champion on ${FLOORS[floorName(floor!)]}, as it learns on there`, from: BOARD.generations, lines: [{ name: 'The champion', series: 0, band: floors.each[floorName(floor!)]!.each[creature]!.band }] }),
      choices: (body) => BOARD.floors.map((floor) => ({ ...usual, name: start(FLOORS[floorName(floor)]!), body, floor })),
      mine: (ran, { body, floor }) => { const f = floorName(floor!), line = 2 * BOARD.floors.findIndex((one) => floorName(one) === f), end = ran.after.at(-1)!; return { curves: [{ name: 'This device', values: ran.after }], dots: [{ line, value: ran.after[0]! }, { line: line + 1, value: end }], says: `${on(ran)}, a champion of the flat went ${num(ran.after[0]!)} body lengths on ${FLOORS[f]}, and ${num(end)} after ${BOARD.relearn} more generations.${beside(end, seedsAt(ran, floors.each[f]!.each[body]!.values[1]), ran, 'ended at %', 3)}` }; },
    },
    {
      id: 'champion', question: 'Is the champion only a lucky one?', says: `The champion goes ${said(champion.champion)} body lengths and the middle of its swarm ${said(champion.median)}. ${kept >= 0.5 ? `So a brain with noise on every number keeps ${Math.round(100 * kept)}% of the distance.` : `So noise on every number costs a brain ${Math.round(100 * (1 - kept))}% of the distance.`}`,
      note: 'The rest of the swarm is the champion with noise added to every number of its brain. The evolution strategy raises the average of the swarm and not its best, so it should end at a brain that survives being nudged.',
      strips: (creature) => two(`${start(named(creature))} in generation ${BOARD.generations}`, 'body lengths', ['The champion', 'The middle of its swarm'], champion.each[creature]!, [0, 1]),
      curve: (creature) => ({ title: `${start(named(creature))}: the champion and the middle of its swarm`, from: 1, lines: [{ name: 'The champion', series: 0, band: results.rivals['es']!.each[creature]!.band }, { name: 'The middle of its swarm', series: 1, band: results.learning[creature]!.band }] }),
      choices: (body) => [{ ...usual, name: start(named(body)), body }],
      mine: (ran, { body }) => ({ curves: [{ name: 'Champion here', values: ran.champion }, { name: 'Middle here', values: ran.median }], dots: [{ line: 0, value: ran.champion.at(-1)! }, { line: 1, value: ran.median.at(-1)! }], says: `${on(ran)}, the champion went ${num(ran.champion.at(-1)!)} body lengths and the middle of its swarm ${num(ran.median.at(-1)!)}.${beside(ran.champion.at(-1)!, seedsAt(ran, champion.each[body]!.values[0]), ran, 'has a champion at %', 3)}` }),
    },
    {
      id: 'shrink', question: 'What does a smaller brain cost?', says: `With 8 bits for each number in place of 32, the champions go ${said(shrink.eight)} body lengths against ${said(shrink.full)}. ${sure ? `The change is ${num(at(shrink.change), 2)} body lengths, with an interval of ${range(shrink.change, 2)}.` : `The interval of the change, ${range(shrink.change, 2)}, holds zero, so ${all} runs show no cost.`}`,
      note: 'A link carries the 8-bit brain, and that is the one that races.',
      strips: (creature) => two(`${start(named(creature))}'s champion`, 'body lengths', ['32 bits a number', '8 bits a number'], shrink.each[creature]!, [0, 1]),
      choices: (body) => [{ ...usual, name: start(named(body)), body }],
      mine: (ran, { body }) => ({ curves: [], dots: [{ line: 0, value: ran.last }, { line: 1, value: ran.eight }], says: `${on(ran)}, the champion went ${num(ran.last, 2)} body lengths, and ${num(ran.eight, 2)} with 8 bits a number.${beside(ran.eight, seedsAt(ran, shrink.each[body]!.values[1]), ran, 'went % with 8 bits', 3)}` }),
    },
  ];
}
