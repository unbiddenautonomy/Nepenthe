/** What a world and its changes are called on the page. */
import type { Floor } from '../core/ground.ts';
import { SPEC } from '../core/spec.ts';
import { alike, DIALS, HOME, STOPS, STRENGTH, TURNS, type Dials, type Limits, type World } from '../core/world.ts';
import type { Frame } from '../core/body.ts';
import { ANIMALS, closest } from '../zoo/animals.ts';
import type { Kind } from '../zoo/lesson.ts';
import { FLOOR_NAMES } from './look.ts';
import type { Task } from './task.ts';

/** A floor in a word or two, such as "Tilt 5° up". */
export const floorWords = ({ kind, degrees = 0 }: Floor): string => (kind === 'tilt' ? `Tilt ${Math.abs(degrees)}°${degrees ? (degrees > 0 ? ' up' : ' down') : ''}` : FLOOR_NAMES[kind]);
/** "energy, falls and weight" */
export const list = (words: readonly string[]): string => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** How many times as heavy as at home: 0.6, 1.4, 4. */
export const heavier = (weight: number): string => { const times = weight / SPEC.world.gravity; return times < 4 ? times.toFixed(1).replace('.0', '') : times.toFixed(0); };
/** The stops of the air, by what it leaves of a speed. */
const AIRS: Readonly<Record<number, string>> = { [STOPS.air[0]]: 'None', [STOPS.air[1]]: 'Thin', [STOPS.air[2]]: 'Light', [STOPS.air[3]]: 'Thick', [STOPS.air[4]]: 'Like water' };
const airWords = (air: number): string => (air === HOME.air ? 'No air' : air === STOPS.air[4] ? 'Air like water' : `${AIRS[air]!} air`);
/** The bars, in the order that they stand in. */
export const BAR_NAMES = { energy: 'Energy', weight: 'Size', fragility: 'Fragility', air: 'Air', joints: 'Joints', grip: 'Grip' } as const;
/** Each stop of a bar: the word at its end, and what it does, in a sentence. */
export const STOP_WORDS = {
  energy: (energy: Limits['energy']) => (energy === null ? ['Endless', 'It never runs out. What it spends still counts as a cost.'] : [`${energy} a second`, `It comes back fast enough for ${energy} body lengths a second, at an energy per distance of 1. Whoever spends more grows weak until it has rested.`]),
  weight: (weight: number) => (weight === HOME.weight ? ['Its own', 'To a muscle, a larger body is a stronger pull of the ground.'] : [`${heavier(weight)}× as heavy`, `To a muscle, a larger body is a stronger pull of the ground: here ${weight}, and ${HOME.weight} at home.`]),
  fragility: (fragility: Limits['fragility']) => ([['Unbreakable', 'Falls cost it nothing.'], ['A fall ends its run', 'A fall is anything but a foot on the floor, or a bone that bends the wrong way.']] as const)[fragility],
  air: (air: number) => [AIRS[air]!, air === 1 ? 'It takes nothing from a speed.' : `It takes half of any speed in ${((SPEC.world.dt * Math.log(0.5)) / Math.log(air)).toFixed(1)} seconds.`],
  joints: (joints: number) => (joints ? [joints === HOME.joints ? 'Rub' : 'Rub a little', 'A swing in the body dies out soon.'] : ['Do not rub', 'The body swings like the springs it is made of.']),
  grip: (grip: number) => [`${100 * grip}%`, grip === 1 ? 'All that the floor has.' : 'Its feet slip.'],
} as const;

/** Under each heading, the dials that stand there: what each is called, and what it turns. */
export const DIAL_GROUPS: readonly (readonly [string, Partial<Record<keyof Dials, readonly [string, string]>>])[] = [
  ['What its walk earns', { pace: ['Pace', 'It earns this pace, and nothing for going faster. Its beat goes with it.'] }],
  ['What each cost counts for', { work: ['Energy', 'The work of its muscles.'], hold: ['Holding on', 'Muscles that pull without a break.'], land: ['Hard landings', 'A foot that has to carry nearly all of the body, or more.'], scuff: ['Scuffed feet', 'Feet that hit the floor at speed, or slide on it.'], shake: ['Shaking', 'Knocks that go through the whole body.'], rush: ['Haste', 'Muscles that change their mind all the time.'] }],
  ['How the swarm is taught', { beat: ['Beat', 'The clock in its body, which ticks once a stride.'], start: ['Rough starts', 'How hard the runs of a lesson begin: pushed, and with its muscles anywhere.'], noise: ['Variety', 'How much the creatures of a swarm differ from their champion.'], step: ['Step', 'How far the champion moves after each generation, towards those that did better.'] }],
];
export const DIAL_NAMES = Object.fromEntries(DIAL_GROUPS.flatMap(([, dials]) => Object.entries(dials).map(([dial, [name]]) => [dial, name]))) as Record<keyof Dials, string>;
const PACES = ['A stroll', 'A slow walk', 'An unhurried walk', 'A trot', 'A run', 'A gallop'] as const;
/** What each cost is called and what it is, in the order of `COSTS`. */
export const COSTS_ARE = Object.values(DIAL_GROUPS[1]![1]);
/** The pace that is paid for, in the words that go on a sentence. */
export const paceWords = (pace: number): string => PACES[(DIALS.pace as readonly number[]).indexOf(pace)]!.toLowerCase();
/** Where a dial stands. */
export const dialWord = (dial: keyof Dials, stop: number): string => (dial === 'pace' ? PACES[(DIALS.pace as readonly number[]).indexOf(stop)]! : stop === 1 ? 'As it is' : stop === 0 ? { beat: '', noise: '', start: 'From rest', step: 'It never learns' }[dial as 'beat'] ?? 'Nothing' : `${stop}×`);
/** The same in a word or two for the graph: "Energy cost 4×". */
const dialMark = (dial: keyof Dials, stop: number): string => (dial === 'pace' ? `Paid for ${paceWords(stop)}` : `${DIAL_NAMES[dial]}${dial in DIAL_GROUPS[1]![1] ? ' cost' : ''} ${stop}×`);

/** "a hare", "an elephant" */
const one = (name: string) => `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name.toLowerCase()}`;
/** Which real animal pushes about as hard for its weight as this creature. */
export function pushesLike(frame: Frame, world: Pick<World, 'limits' | 'pull'>): string {
  const like = closest(frame, world);
  return typeof like !== 'string' ? `about as hard as ${one(like.name)}` : like === 'stronger' ? `harder than ${one(ANIMALS[0]!.name)}` : `less hard than ${one(ANIMALS.at(-1)!.name)}`;
}

/** What is different in the second world, in a word or two each. They stand at the line that marks the change. */
export function changes(was: World, now: World): string[] {
  const { limits: a, pull: p } = was, { limits: b, pull: q } = now, words: string[] = [], floor = floorWords(now.ground.floor);
  if (floor !== floorWords(was.ground.floor)) words.push(floor);
  if (a.energy !== b.energy) words.push(b.energy === null ? 'Endless energy' : `Energy ${b.energy}`);
  if (a.weight !== b.weight) words.push(b.weight === HOME.weight ? 'Its own weight' : `Weight ${heavier(b.weight)}×`);
  if (a.fragility !== b.fragility) words.push(b.fragility ? 'Falls count' : 'Unbreakable');
  if (a.shoves !== b.shoves) words.push(b.shoves ? 'Shoves' : 'No shoves');
  if (a.air !== b.air) words.push(airWords(b.air));
  if (a.joints !== b.joints) words.push(b.joints ? 'Joints rub' : 'Joints do not rub');
  if (a.grip !== b.grip) words.push(`Grip ${100 * b.grip}%`);
  for (const dial of TURNS) if (a[dial] !== b[dial]) words.push(dialMark(dial, b[dial]));
  const count = (pull: World['pull'], of: number) => pull?.reduce((n, s) => n + Number(s === of), 0) ?? 0, slack = count(q, STRENGTH.slack), weak = count(q, STRENGTH.weak);
  if (slack !== count(p, STRENGTH.slack)) words.push(slack ? `${slack} slack` : 'None slack');
  if (weak !== count(p, STRENGTH.weak)) words.push(weak ? `${weak} weak` : 'None weak');
  return words.length ? words : p !== q ? ['Muscles'] : [];
}

/** What the recorded lessons are called. */
export const LESSON_NAMES: Readonly<Record<Kind, string>> = { home: 'Learns to walk', lame: 'Goes lame', course: 'Hurdles and bars' };
/** What is not a dial of the lesson. */
export const OUTSIDE = (Object.keys(HOME) as (keyof Limits)[]).filter((k) => !(k in DIALS));
/** The dials in one line, for their drawer when it is closed. */
export function turnedInShort(limits: Limits): string {
  const turned = TURNS.filter((dial) => limits[dial] !== HOME[dial]).map((dial) => dialMark(dial, limits[dial])); return turned.length ? turned.join(', ') : 'As every swarm is taught';
}
/** The whole of its world in one line, for the drawer when it is closed: what is not as it was when the creature came. */
export function inShort({ limits, pull }: Pick<World, 'limits' | 'pull'>, task: Task): string {
  const { energy, weight, fragility, shoves, air, joints, grip } = limits, course = task === 'course' ? ['hurdles and bars'] : [];
  if (alike(limits, HOME, OUTSIDE) && !pull && !course.length) return 'As every creature is met';
  const parts = [...course, ...(energy === HOME.energy ? [] : [`energy ${energy} a second`]), ...(weight === HOME.weight ? [] : [`${heavier(weight)}× as heavy`]), ...(fragility ? [] : ['unbreakable']), ...(shoves ? ['shoves'] : []), ...(air === HOME.air ? [] : [airWords(air).toLowerCase()]), ...(joints === HOME.joints ? [] : [joints ? 'joints that rub a little' : 'joints that do not rub']), ...(grip === HOME.grip ? [] : [`${Math.round(100 * grip)}% of the grip`]), ...(pull ? ['not all muscles whole'] : [])];
  return `Changed: ${parts.join(', ')}`;
}
