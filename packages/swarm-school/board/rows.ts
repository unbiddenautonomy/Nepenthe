/** What the Board asks, says and shows, row by row. Every number and every verdict is worked out from the results, and nothing here touches the page. */
import type { BrainKind } from '../core/brain.ts';
import { MAIN, type Method } from '../core/engine.ts';
import { COURSE_EXAM_IS, EXAM, EXAM_IS, FOOD_EXAM_IS, passes, type Exam } from '../core/exam.ts';
import { FOOD } from '../core/food.ts';
import type { Gait } from '../core/gait.ts';
import { HURDLES } from '../core/hurdles.ts';
import type { Floor } from '../core/ground.ts';
import { SPEC } from '../core/spec.ts';
import { timesOf, type Price } from '../core/way.ts';
import { floorName } from '../zoo/lesson.ts';
import { COURSE_EVERY, crosses, type Past } from './course.ts';
import { finds, type Ate } from './food.ts';
import { LIVES, type Life, type LifeMeasure } from './life.ts';
import { BOARD } from './plan.ts';
import type { Band, Middle, Results, Side, Two } from './results.ts';

/** One line of a strip chart: a dot for each run, and the middle of them. Null is a run that never got there. `good` is how many of them ended with a good walker, where that is what counts. */
export interface Strip { name: string; values: readonly (number | null)[]; middle: Middle; series: number; good?: number }
export interface Strips { title: string; unit: string; places: number; log?: boolean; lines: Strip[] }
/** Bands over the generations. The first value belongs to generation `from`. The dashed line stands at the mark that a champion has to reach. */
export interface Curve { title: string; /** The generation of the first point, and how many lie between two. */ from: number; every?: number; mark: { at: number; says: string }; lines: { name: string; series: number; band: Band }[] }
/** A run that the visitor's device can make: one line of the plan, of which a seed is still to be picked. */
export interface Choice { name: string; body: string; method: Method; brain: BrainKind; n: number; generations: number; untilPassed: boolean; floor?: Floor; /** It has to eat, or it learns on a course. */ eats?: boolean; sees?: boolean; /** As built, in place of like an animal. */ life?: Life }
/** What such a run came to. */
export interface Ran {
  engine: 'gpu' | 'cpu'; seed: number;
  /** On this device: the whole run, and until the champion was a good walker. */
  seconds: number; untilPassed: number;
  /** One value a generation, as in a record. */
  champion: number[]; median: number[]; lengths: number[]; reached: number | null;
  /** The last champion's exam, the same with 8 bits a number, and on the other floor how far it came: before, and after each generation there. */
  last: Exam; eight: Exam; after: number[];
  /** For creatures that eat: the shares of the food ahead and behind that each champion took in its exam, and the last one with a blindfold on. */
  food?: { ahead: number[]; behind: number[]; blind: Ate; price: Price };
  /** For those on a course: how high each champion climbed and how low it ducked in its exam, and the last one with its eyes shut. */
  course?: { climbs: number[]; ducks: number[]; shut: Past };
  /** How the last champion moves in one test, where a row asks for it. */
  gait?: Pick<Gait, 'air' | 'cost' | 'jolt'>;
}
/** The visitor's run in the row's own terms: curves over the bands, a dot on some of the strips, and what came of it. */
export interface Mine { curves: { name: string; values: readonly number[] }[]; dots: { line: number; value: number | null }[]; /** On each of the row's other strip charts. */ more?: { line: number; value: number | null }[][]; says: string }
export interface Row {
  id: string; question: string;
  /** The answer, and what a reader has to know to trust it. */
  says: string; note: string;
  strips(creature: string): Strips; /** More measures of the same runs. */ more?(creature: string): Strips[]; curve?(creature: string, choice: Choice): Curve;
  choices(creature: string): Choice[]; mine(ran: Ran, choice: Choice): Mine;
}

export const num = (n: number, places = 1): string => n.toFixed(places).replace(/^-(?=.*[1-9])/, '−').replace(/^-/, '');
const count = (n: number) => n.toLocaleString('en-GB'), list = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`), start = (text: string) => text[0]!.toUpperCase() + text.slice(1);
const seconds = (s: number) => (Math.round(s) === 1 ? '1 second' : `${num(s, 0)} seconds`);
const range = ({ low, high }: Middle, places = 1) => `${low === null ? 'never' : num(low, places)} to ${high === null ? 'never' : num(high, places)}`;
/** A mean and its interval. "Never" stands for a middle that includes runs that never got there. */
export const said = (m: Middle, places = 1): string => (m.mean === null ? 'never' : `${num(m.mean, places)} (${range(m, places)})`);
const at = (m: Middle) => m.mean ?? Infinity, overlap = (a: Middle, b: Middle) => (a.low ?? Infinity) <= (b.high ?? Infinity) && (b.low ?? Infinity) <= (a.high ?? Infinity);

/** Who went furthest, and which neighbours are too close to call. */
export function ranking(of: readonly { name: string; middle: Middle }[]): string {
  const [first, ...rest] = of.toSorted((a, b) => at(b.middle) - at(a.middle)), order = [first!, ...rest], close = order.slice(1).flatMap((b, i) => (overlap(order[i]!.middle, b.middle) ? [`${order[i]!.name} and ${b.name}`] : []));
  return `${start(first!.name)} went ${num(at(first!.middle))} body lengths, ${list(rest.map((r) => `${r.name} ${num(at(r.middle))}`))}. ${close.length ? `${start(list(close))} are too close to call by distance, because the intervals overlap.` : 'No two of the intervals overlap.'}`;
}

const METHODS = { ars: 'simple random search', es: 'the evolution strategy', random: 'blind guessing' } as const satisfies Record<Method, string>;
const BRAINS = { network: 'the network', 'one-layer': 'the one-layer brain', 'no-metronome': 'the network without its metronome' } as const satisfies Record<BrainKind, string>;

/** The room says so when another method does better than its own at the same price. */
export function owned({ rivals }: { rivals: Record<string, Pick<Side, 'all'>> }): string {
  const mine = rivals[MAIN]!.all, best = Object.values(rivals).map((r) => r.all).toSorted((a, b) => at(b) - at(a))[0]!;
  return best === mine || overlap(best, mine) ? '' : ` This room teaches by ${METHODS[MAIN]}, so its own method is not the best one here.`;
}

const LIFE_NAMES = { free: 'As built', animal: 'Like an animal' } as const satisfies Record<Life, string>;
const LIFE_SAYS = { air: { title: 'Time with every foot off the ground', unit: '%', places: 0, says: 'time in the air', after: '%' }, cost: { title: 'Energy per distance', unit: '', places: 2, says: 'energy per distance', after: '' }, jolt: { title: 'Jolts to the head, in gravities', unit: 'gravities', places: 1, says: 'jolts to the head', after: ' gravities' } } as const satisfies Record<Exclude<LifeMeasure, 'lengths'>, object>, MOVES = ['air', 'cost', 'jolt'] as const;
/** What changed between two ways of living, for each measure whose intervals stand apart, and which measures show no clear change. */
export function livesApart({ free, animal }: Results['lives']['all']): string {
  const clear = MOVES.filter((m) => !overlap(free[m], animal[m])), same = MOVES.filter((m) => !clear.includes(m)).map((m) => LIFE_SAYS[m].says), read = (of: Middle, m: (typeof MOVES)[number]) => `${num(at(of), LIFE_SAYS[m].places)}${LIFE_SAYS[m].after}`;
  return `${clear.length ? `Like an animal, the champions come to ${list(clear.map((m) => `${read(animal[m], m)} for their ${LIFE_SAYS[m].says} against ${read(free[m], m)} as built`))}.` : ''}${same.length ? `${clear.length ? ' There is' : 'There is'} no clear change in their ${same.length > 1 ? `${same.slice(0, -1).join(', ')} or ${same.at(-1)}` : same[0]}.` : ''}`;
}

const FLOORS: Record<string, string> = Object.fromEntries(BOARD.floors.map((f) => [floorName(f), f.kind === 'tilt' ? `${Math.abs(f.degrees)} degrees ${f.degrees > 0 ? 'up' : 'down'}` : { steps: 'steps', gap: 'a gap', ice: 'an ice patch' }[f.kind]]));
const usual = { method: MAIN, brain: 'network', n: BOARD.n, generations: BOARD.generations, untilPassed: false } as const, millions = (n: number, generations: number) => (n * generations * SPEC.world.episode) / 1e6;
const GOOD = { at: EXAM.lengths, says: `in the exam, in body lengths. A good walker goes ${EXAM.lengths}` } as const;

/** How much higher and lower something makes a creature climb and duck, in points of its height, for each that is sure. An interval that holds zero shows nothing. */
export function adds([climbs, ducks]: readonly [Middle, Middle]): string {
  const by = ({ mean, low, high }: Middle, [more, less]: readonly [string, string]) => { const ends = [Math.abs(low ?? 0), Math.abs(high ?? 0)]; return (low ?? 0) > 0 || (high ?? 0) < 0 ? `${num(Math.abs(mean!))} points ${mean! > 0 ? more : less} (${num(Math.min(...ends))} to ${num(Math.max(...ends))})` : ''; };
  return list([by(climbs, ['higher over hurdles', 'less high over hurdles']), by(ducks, ['less low under bars', 'lower under bars'])].filter(Boolean));
}

export function rowsOf(results: Results): Row[] {
  const { creatures, seeds } = results, named = (id: string) => `the ${creatures.find((c) => c.id === id)!.name.toLowerCase()}`, all = seeds.length * creatures.length;
  const on = ({ engine }: Ran) => (engine === 'gpu' ? 'On this device\'s GPU' : 'On this device\'s processor'), marked = (e: Exam) => `${num(e.lengths)} body lengths and stayed up on ${e.upright} of ${EXAM.starts} starts${passes(e) ? ', so it is a good walker' : ''}`;
  /** The same seed on the Board. A GPU may round the last digit another way, and then the two runs part. */
  const beside = (mine: number | null, was: number | null | undefined, ran: Ran, unit: string, places: number) => {
    if (was === undefined) return '';
    const say = (n: number | null) => (n === null ? `never got there` : unit.replace('%', num(n, places))), same = mine === was;
    return ` The recorded run of the same seed ${say(was)}${same ? ', the same.' : `.${ran.engine === 'gpu' ? ' A GPU may round the last digit of a number another way, and a run that differs once goes its own way from there.' : ''}`}`;
  };
  const seedsAt = (ran: Ran, of: readonly (number | null)[]) => of[seeds.indexOf(ran.seed)], two = (title: string, unit: string, names: readonly [string, string], { values, middles }: Two, series: readonly [number, number]): Strips => ({ title, unit, places: 1, lines: names.map((name, i) => ({ name, values: values[i]!, middle: middles[i]!, series: series[i]! })) });
  /** Three methods or three brains at the same price. */
  const contest = <K extends string>(id: string, question: string, note: string, names: Record<K, string>, of: Record<string, Side>, setup: (key: K) => Partial<Choice>, more = ''): Row => {
    const keys = Object.keys(names) as K[];
    return {
      id, question, note, says: `Of ${all} runs each, ${list(keys.map((k) => `${names[k]} ended with a good walker in ${of[k]!.good}`).map((words, i) => (i ? words.replace(' ended with a good walker', '') : words)))}. ${ranking(keys.map((k) => ({ name: names[k], middle: of[k]!.all })))}${more}`,
      strips: (creature) => ({ title: `${start(named(creature))}'s last champion in the exam`, unit: 'body lengths', places: 1, lines: keys.map((k, i) => { const { ends, middle, good } = of[k]!.each[creature]!; return { name: start(names[k]), values: ends, middle, good, series: i }; }) }),
      curve: (creature) => ({ title: `${start(named(creature))}'s champion, generation by generation`, from: 1, mark: GOOD, lines: keys.map((k, i) => ({ name: start(names[k]), series: i, band: of[k]!.each[creature]!.band })) }),
      choices: (body) => keys.map((k) => ({ ...usual, name: start(names[k]), body, ...setup(k) })),
      mine: (ran, choice) => { const line = keys.findIndex((k) => { const s = { ...usual, ...setup(k) }; return s.method === choice.method && s.brain === choice.brain; }); return { curves: [{ name: 'This device', values: ran.lengths }], dots: [{ line, value: ran.last.lengths }], says: `${on(ran)}, ${names[keys[line]!]} made a champion that went ${marked(ran.last)}, after ${count(millions(choice.n, choice.generations))} million creature-steps and ${seconds(ran.seconds)}.${beside(ran.last.lengths, seedsAt(ran, of[keys[line]!]!.each[choice.body]!.ends), ran, 'went %', 3)}` }; },
    };
  };

  const quick = creatures.map(({ id }) => ({ id, ...results.learning[id]! })).sort((a, b) => at(a.generations) - at(b.generations)), never = quick.reduce((n, c) => n + c.reached.filter((g) => g === null).length, 0), own = results.rivals[MAIN]!;
  const sized = (creature: string) => (results.sizes[creature] ? creature : Object.keys(results.sizes)[0]!), swarms = Object.keys(results.sizes[sized('')]!).map(Number).sort((a, b) => a - b);
  const cheapest = Object.entries(results.sizes).map(([id, of]) => { const by = (k: 'steps' | 'generations') => swarms.toSorted((a, b) => at(of[a]![k]) - at(of[b]![k]))[0]!, cheap = by('steps'), fast = by('generations'); return `For ${named(id)}, a swarm of ${count(cheap)} needs the fewest creature-steps to make a good walker, ${num(at(of[cheap]!.steps))} million, and a swarm of ${count(fast)} the fewest generations, ${num(at(of[fast]!.generations), 0)}.`; });
  const { floors, champion, shrink, food, course, lives } = results, gained = adds(course.gain), seen = adds(course.eyes), percent = (n: number) => `${num(n, 0)}%`, both = ([ahead, behind]: Ate) => `${percent(100 * ahead)} of the food ahead and ${percent(100 * behind)} of the food behind`, short = creatures.filter(({ id }) => food.each[id]!.good < seeds.length).map(({ id }) => `${named(id)} in ${food.each[id]!.good}`), hardest = Object.entries(floors.each).sort(([, a], [, b]) => at(a.before) - at(b.before)), kept = at(champion.median) / at(champion.champion), sure = Number(num(shrink.change.low ?? 0, 2).replace('−', '-')) > 0 || Number(num(shrink.change.high ?? 0, 2).replace('−', '-')) < 0;
  return [
    {
      id: 'learning', question: 'How soon does it walk well?',
      says: `The champion of ${count(BOARD.n)} creatures is a good walker after ${num(at(quick[0]!.generations), 0)} generations for ${named(quick[0]!.id)}, the quickest, and after ${num(at(quick.at(-1)!.generations), 0)} for ${named(quick.at(-1)!.id)}, the slowest. ${never ? `In ${never} of ${all} runs it never was within ${BOARD.generations} generations.` : `It was in every one of ${all} runs.`} At the end of the run it is one in ${own.good} of them.`,
      note: EXAM_IS,
      strips: () => ({ title: 'Generations until the champion is a good walker', unit: 'generations', places: 0, lines: creatures.map(({ id, name }) => ({ name, values: results.learning[id]!.reached, middle: results.learning[id]!.generations, series: 0 })) }),
      curve: (creature) => ({ title: `${start(named(creature))}'s champion, generation by generation`, from: 1, mark: GOOD, lines: [{ name: 'The champion', series: 0, band: own.each[creature]!.band }] }),
      choices: (body) => [{ ...usual, name: start(named(body)), body, untilPassed: true }],
      mine: (ran, { body }) => ({ curves: [{ name: 'This device', values: ran.lengths }], dots: [{ line: creatures.findIndex((c) => c.id === body), value: ran.reached }], says: `${on(ran)}, ${ran.reached === null ? `the champion was never a good walker in ${BOARD.generations} generations` : `the champion was a good walker after ${ran.reached} generations and ${seconds(ran.untilPassed)}`}.${beside(ran.reached, seedsAt(ran, results.learning[body]!.reached), ran, 'took %', 0)}` }),
    },
    contest('rivals', 'Does it beat its rivals?', `Each spends the same ${count(millions(BOARD.n, BOARD.generations))} million creature-steps a run, and a champion's mark is its exam. The evolution strategy is what this room taught with at first. Here it feels the world on the same scale as its rival, and has the best step that we found for it. Blind guessing keeps the best of all the brains it has tried.`, METHODS, results.rivals, (method) => ({ method }), owned(results)),
    contest('brains', 'Does the brain matter?', `All three learn by ${METHODS[MAIN]}. The network has ${SPEC.brain.hidden} cells between what it feels and its muscles, and the one-layer brain has none. The metronome is a steady beat that the brain can hear.`, BRAINS, results.brains, (brain) => ({ brain })),
    {
      id: 'sizes', question: 'How large should a swarm be?', says: cheapest.join(' '), note: `A creature-step is one creature for ${SPEC.world.dt * 1000} thousandths of a second. A processor pays for each one, and a GPU works out thousands at a time, so there a large swarm costs less time than its creature-steps say.`,
      strips: (creature) => ({ title: `${start(named(sized(creature)))}: millions of creature-steps until the champion is a good walker`, unit: 'millions', places: 1, log: true, lines: swarms.map((n) => { const of = results.sizes[sized(creature)]![n]!; return { name: `${count(n)} creatures`, values: of.reached.map((g) => (g === null ? null : millions(n, g))), middle: of.steps, series: 0 }; }) }),
      choices: (creature) => swarms.map((n) => ({ ...usual, name: `${count(n)} creatures`, body: sized(creature), n, generations: results.sizes[sized(creature)]![n]!.most, untilPassed: true })),
      mine: (ran, { body, n }) => ({ curves: [], dots: [{ line: swarms.indexOf(n), value: ran.reached === null ? null : millions(n, ran.reached) }], says: `${on(ran)}, ${ran.reached === null ? `${count(n)} creatures never made a good walker` : `${count(n)} creatures made a good walker after ${num(millions(n, ran.reached))} million creature-steps and ${seconds(ran.untilPassed)}`}.${beside(ran.reached, seedsAt(ran, results.sizes[body]![n]!.reached), ran, 'took % generations', 0)}` }),
    },
    {
      id: 'floors', question: 'Does it cope with a floor it has never met?',
      says: `On the flat the champions go ${num(at(floors.flat))} body lengths in the exam. On other floors the same brains go ${list(hardest.map(([f, v]) => `${num(at(v.before))} on ${FLOORS[f]}`))}. After ${BOARD.relearn} more generations there, they go ${list(hardest.map(([f, v]) => `${num(at(v.after))} on ${FLOORS[f]}`))}.`,
      note: 'Every champion here learned on the flat alone.',
      strips: (creature) => ({ title: `${start(named(creature))}'s champions of the flat, at once and after ${BOARD.relearn} more generations there`, unit: 'body lengths', places: 1, lines: BOARD.floors.flatMap((floor) => { const f = floorName(floor), { values, middles } = floors.each[f]!.each[creature]!; return [{ name: `${start(FLOORS[f]!)}, at once`, values: values[0], middle: middles[0], series: 1 }, { name: `${start(FLOORS[f]!)}, later`, values: values[1], middle: middles[1], series: 0 }]; }) }),
      curve: (creature, { floor }) => ({ title: `${start(named(creature))}'s champion on ${FLOORS[floorName(floor!)]}, as it learns on there`, from: BOARD.generations, mark: GOOD, lines: [{ name: 'The champion', series: 0, band: floors.each[floorName(floor!)]!.each[creature]!.band }] }),
      choices: (body) => BOARD.floors.map((floor) => ({ ...usual, name: start(FLOORS[floorName(floor)]!), body, floor })),
      mine: (ran, { body, floor }) => { const f = floorName(floor!), line = 2 * BOARD.floors.findIndex((one) => floorName(one) === f), end = ran.after.at(-1)!; return { curves: [{ name: 'This device', values: ran.after }], dots: [{ line, value: ran.after[0]! }, { line: line + 1, value: end }], says: `${on(ran)}, a champion of the flat went ${num(ran.after[0]!)} body lengths on ${FLOORS[f]}, and ${num(end)} after ${BOARD.relearn} more generations.${beside(end, seedsAt(ran, floors.each[f]!.each[body]!.values[1]), ran, 'ended at %', 3)}` }; },
    },
    {
      id: 'food', question: 'Does it find its food?',
      says: `After ${food.generations} generations with food, the champion finds it in ${food.good} of ${all} runs: it takes at least ${percent(100 * FOOD.exam.share)} of what falls ahead of it, and of what falls behind.${short.length ? ` Of ${seeds.length} runs each, ${list(short)}, and every other creature in all of them.` : ''} With a blindfold on, ${food.blind ? `${food.blind} of the same champions still do` : 'none of the same champions does'}. For each body length back to food, ${list(creatures.filter(({ id }) => food.each[id]!.good === seeds.length && food.each[id]!.times !== null).map(({ id }) => `${named(id)} spends ${num(food.each[id]!.times!, 2)}`))} times what one ahead costs it, in the middle of its swarms.`,
      note: `${FOOD_EXAM_IS} The blindfold hides where the food lies, and nothing else. A creature seen from the side cannot turn around, so for food behind it, it has to run backwards.`,
      strips: (creature) => ({ title: `What ${named(creature)}'s last champion took in the exam`, unit: '%', places: 0, lines: ['Food ahead', 'Food behind', 'Ahead, blindfolded', 'Behind, blindfolded'].map((name, i) => { const { values, middle, good } = food.each[creature]!.lines[i]!; return { name, values, middle, good, series: i % 2 }; }) }),
      more: (creature) => [{ title: 'What a body length toward food costs', unit: 'energy per distance', places: 2, lines: ['Ahead', 'Back'].map((name, i) => ({ name, ...food.each[creature]!.prices[i]!, series: i })) }],
      curve: (creature) => ({ title: `${start(named(creature))}'s champion, generation by generation`, from: 1, mark: { at: 100 * FOOD.exam.share, says: `in the exam, in % of the food that it took. It practises until generation ${food.practice}, and ${percent(100 * FOOD.exam.share)} of both is enough` }, lines: ['Food ahead', 'Food behind'].map((name, i) => ({ name, series: i, band: food.each[creature]!.bands[i]! })) }),
      choices: (body) => [{ ...usual, name: start(named(body)), body, generations: food.generations, eats: true }],
      mine: (ran, { body }) => { const { ahead, behind, blind, price } = ran.food!, times = timesOf(price), end: Ate = [ahead.at(-1)!, behind.at(-1)!], here = (n: number) => Number((100 * n).toFixed(1)); return { curves: [{ name: 'Ahead, here', values: ahead.map(here) }, { name: 'Behind, here', values: behind.map(here) }], dots: [...end, ...blind].map((n, line) => ({ line, value: here(n) })), more: [price.flatMap((value, line) => (value === null ? [] : [{ line, value }]))], says: `${on(ran)}, the champion took ${both(end)}${finds(end) ? ', so it finds its food' : ''}. With a blindfold on, it took ${both(blind)}.${times === null ? '' : ` A body length back cost it ${num(times, 2)} times one ahead.`}${beside(here(end[1]), seedsAt(ran, food.each[body]!.lines[1].values), ran, 'took %% of the food behind', 1)}` }; },
    },
    {
      id: 'course', question: 'What can it climb over and duck under?',
      says: `After ${course.generations} generations, the last ${course.generations - course.walks} of them on a course, ${list(creatures.map(({ id }) => { const [climbs, ducks] = course.each[id]!.lines; return `${named(id)} climbs ${percent(at(climbs.middle))} of its height and ducks to ${percent(at(ducks.middle))}`; }))}. ${gained ? `That is ${gained} than the same swarms come to after as many generations with nothing in their way.` : 'The same swarms do as well after as many generations with nothing in their way, so the course teaches them nothing.'}`,
      note: `${COURSE_EXAM_IS} ${course.good} of ${all} runs end with one that is. It climbs and does not leap: the dog sets its feet on a hurdle and pushes itself over. ${seen ? `With its eyes open it comes ${seen} than the same champion with its eyes shut.` : 'With its eyes shut, the same champion does as well.'}`,
      strips: (creature) => ({ title: `${start(named(creature))}'s last champion in the exam, in % of its own height`, unit: '%', places: 0, lines: ['It climbs', 'It ducks to', 'It climbs, without a course', 'It ducks to, without a course'].map((name, i) => { const { values, middle, good } = course.each[creature]!.lines[i]!; return { name, values, middle, good, series: i % 2 }; }) }),
      curve: (creature) => ({ title: `${start(named(creature))}'s champion, every ${COURSE_EVERY} generations`, from: COURSE_EVERY, every: COURSE_EVERY, mark: { at: 100 * HURDLES.good.up, says: `in the exam, in % of its own height. The course begins after generation ${course.walks}. Climbing ${percent(100 * HURDLES.good.up)} and ducking to ${percent(100 * HURDLES.good.under)} is good` }, lines: ['It climbs', 'It ducks to'].map((name, i) => ({ name, series: i, band: course.each[creature]!.bands[i]! })) }),
      choices: (body) => [{ ...usual, name: start(named(body)), body, generations: course.generations, sees: true }],
      mine: (ran, { body }) => { const { climbs, ducks, shut } = ran.course!, end: Past = [climbs.at(-1)!, ducks.at(-1)!], here = (n: number) => Number((100 * n).toFixed(1)), so = ([up, down]: Past) => `${percent(100 * up)} of its height and ducks to ${percent(100 * down)}`; return { curves: [{ name: 'Climbs, here', values: climbs.map(here) }, { name: 'Ducks, here', values: ducks.map(here) }], dots: end.map((n, line) => ({ line, value: here(n) })), says: `${on(ran)}, the champion climbs ${so(end)}${crosses(end) ? ', which is good' : ''}. With its eyes shut, it climbs ${so(shut)}.${beside(here(end[0]), seedsAt(ran, course.each[body]!.lines[0].values), ran, 'climbs %%', 1)}` }; },
    },
    {
      id: 'life', question: 'What does living like an animal change?',
      says: `As built, ${lives.good.free} of ${all} swarms end with a good walker, and ${lives.good.animal} of ${all} that live like an animal. ${livesApart(lives.all)}`,
      note: 'Like an animal, energy runs out and comes back slowly, a fall ends the run, a creature has the weight that suits its strength, the air is thin and joints rub. As built, energy is free, falls cost nothing and every creature is very strong for its weight. Three measures come from the last champion in one test, and the distance from its exam in its own world.',
      strips: (creature) => ({ title: `${start(named(creature))}'s last champion in the exam`, unit: 'body lengths', places: 1, lines: LIVES.map((life, i) => { const { good, of } = lives.each[creature]![life]; return { name: LIFE_NAMES[life], ...of.lengths, good, series: i }; }) }),
      more: (creature) => MOVES.map((m) => ({ title: LIFE_SAYS[m].title, unit: LIFE_SAYS[m].unit, places: LIFE_SAYS[m].places, lines: LIVES.map((life, i) => { const { good, of } = lives.each[creature]![life]; return { name: LIFE_NAMES[life], ...of[m], good, series: i }; }) })),
      choices: (body) => LIVES.map((life) => ({ ...usual, name: LIFE_NAMES[life], body, life })),
      mine: (ran, { body, life }) => { const line = LIVES.indexOf(life!), { air, cost, jolt } = ran.gait!; return { curves: [], dots: [{ line, value: ran.last.lengths }], more: [100 * air, cost, jolt].map((value) => (value === null ? [] : [{ line, value }])), says: `${on(ran)}, ${LIFE_NAMES[life!].toLowerCase()}, the champion went ${marked(ran.last)}. It spent ${percent(100 * air)} of its time in the air${cost === null ? '' : ` and ${num(cost, 2)} energy per distance`}.${beside(ran.last.lengths, seedsAt(ran, lives.each[body]![life!].of.lengths.values), ran, 'went %', 3)}` }; },
    },
    {
      id: 'champion', question: 'Is the champion only a lucky one?', says: `In the test of the last generation the champion goes ${said(champion.champion)} body lengths and the middle of its swarm ${said(champion.median)}. ${kept >= 0.5 ? `So a brain with noise on every number keeps ${Math.round(100 * kept)}% of the distance.` : `So noise on every number costs a brain ${Math.round(100 * (1 - kept))}% of the distance.`}`,
      note: `A test is the ${SPEC.world.episode * SPEC.world.dt} seconds from the start line that the whole swarm walks in every generation. The rest of the swarm is the champion with noise added to every number of its brain. ${start(METHODS[MAIN])} raises the average of the swarm and not its best, so it should end at a brain that survives being nudged.`,
      strips: (creature) => two(`${start(named(creature))} in the test of generation ${BOARD.generations}`, 'body lengths', ['The champion', 'The middle of its swarm'], champion.each[creature]!, [0, 1]),
      curve: (creature) => ({ title: `${start(named(creature))}: the champion and the middle of its swarm`, from: 1, mark: { at: SPEC.walk, says: `in the test, in body lengths. ${SPEC.walk} counts as walking` }, lines: ['The champion', 'The middle of its swarm'].map((name, i) => ({ name, series: i, band: champion.each[creature]!.bands[i]! })) }),
      choices: (body) => [{ ...usual, name: start(named(body)), body }],
      mine: (ran, { body }) => ({ curves: [{ name: 'Champion here', values: ran.champion }, { name: 'Middle here', values: ran.median }], dots: [{ line: 0, value: ran.champion.at(-1)! }, { line: 1, value: ran.median.at(-1)! }], says: `${on(ran)}, the champion went ${num(ran.champion.at(-1)!)} body lengths in the last test and the middle of its swarm ${num(ran.median.at(-1)!)}.${beside(ran.champion.at(-1)!, seedsAt(ran, champion.each[body]!.values[0]), ran, 'has a champion at %', 3)}` }),
    },
    {
      id: 'shrink', question: 'What does a smaller brain cost?', says: `With 8 bits for each weight in place of 32, the champions go ${said(shrink.eight)} body lengths in the exam against ${said(shrink.full)}. ${sure ? `The change is ${num(at(shrink.change), 2)} body lengths, with an interval of ${range(shrink.change, 2)}.` : `The interval of the change, ${range(shrink.change, 2)}, holds zero, so ${all} runs show no cost.`}`,
      note: 'A link carries the 8-bit brain, and that is the one that races.',
      strips: (creature) => two(`${start(named(creature))}'s last champion in the exam`, 'body lengths', ['32 bits a weight', '8 bits a weight'], shrink.each[creature]!, [0, 1]),
      choices: (body) => [{ ...usual, name: start(named(body)), body }],
      mine: (ran, { body }) => ({ curves: [], dots: [{ line: 0, value: ran.last.lengths }, { line: 1, value: ran.eight.lengths }], says: `${on(ran)}, the champion went ${num(ran.last.lengths, 2)} body lengths in the exam, and ${num(ran.eight.lengths, 2)} with 8 bits a weight.${beside(ran.eight.lengths, seedsAt(ran, shrink.each[body]!.values[1]), ran, 'went % with 8 bits', 3)}` }),
    },
  ];
}
