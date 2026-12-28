/** What a world and its changes are called on the page. */
import type { Floor } from '../core/ground.ts';
import { SPEC } from '../core/spec.ts';
import { alike, FREE, isFree, STOPS, STRENGTH, type Limits, type World } from '../core/world.ts';
import type { Frame } from '../core/body.ts';
import { ANIMALS, closest } from '../zoo/animals.ts';
import type { Kind } from '../zoo/lesson.ts';
import { likeAnAnimal } from '../zoo/house.ts';
import { FLOOR_NAMES } from './look.ts';
import type { Task } from './task.ts';

/** A floor in a word or two, such as "Tilt 5° up". */
export const floorWords = ({ kind, degrees = 0 }: Floor): string => (kind === 'tilt' ? `Tilt ${Math.abs(degrees)}°${degrees ? (degrees > 0 ? ' up' : ' down') : ''}` : FLOOR_NAMES[kind]);
/** "energy, falls and weight" */
export const list = (words: readonly string[]): string => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** How many times as heavy as the room was built: 1.5, 5, 10. */
export const heavier = (weight: number): string => { const times = weight / SPEC.world.gravity; return times < 4 ? times.toFixed(1).replace('.0', '') : times.toFixed(0); };
/** The stops of the air between "as built" and none, by what it leaves of a speed. */
const AIRS: Readonly<Record<number, string>> = { [STOPS.air[1]]: 'Thinner', [STOPS.air[2]]: 'Thin', [STOPS.air[3]]: 'Very thin', [STOPS.air[4]]: 'None' };
const airWords = (air: number): string => (air === FREE.air ? 'Air as built' : air === 1 ? 'No air' : `${AIRS[air]} air`);
/** The bars, in the order that they stand in. */
export const BAR_NAMES = { energy: 'Energy', weight: 'Size', fragility: 'Fragility', air: 'Air', joints: 'Joints', grip: 'Grip' } as const;
/** Each stop of a bar: the word at its end, and what it does, in a sentence. */
export const STOP_WORDS = {
  energy: (energy: Limits['energy']) => (energy === null ? ['Endless', 'Energy costs it nothing.'] : [`${energy} a second`, `It comes back fast enough for ${energy} body lengths a second, at an energy per distance of 1. Whoever spends more grows weak until it has rested.`]),
  weight: (weight: number) => (weight === FREE.weight ? ['As built', 'It is very strong for its weight, as only a tiny animal is.'] : [`${heavier(weight)}× as heavy`, `To a muscle, a larger body is a stronger pull of the ground: here ${weight}, and ${FREE.weight} as built.`]),
  fragility: (fragility: Limits['fragility']) => ([['Unbreakable', 'Falls cost it nothing.'], ['A fall ends its run', 'A fall is anything but a foot on the floor.']] as const)[fragility],
  air: (air: number) => [air === FREE.air ? 'As built' : (AIRS[air] ?? 'Thinner'), air === 1 ? 'It takes nothing from a speed.' : `It takes half of any speed in ${((SPEC.world.dt * Math.log(0.5)) / Math.log(air)).toFixed(1)} seconds.`],
  joints: (joints: number) => (joints ? [joints === STOPS.joints[1] ? 'Rub a little' : 'Rub', 'A swing in the body dies out at once.'] : ['As built', 'Nothing rubs in them, and the body swings like the springs it is made of.']),
  grip: (grip: number) => [`${100 * grip}%`, grip === 1 ? 'All that the floor has.' : 'Its feet slip.'],
} as const;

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
  if (a.weight !== b.weight) words.push(b.weight === FREE.weight ? 'Weight as built' : `Weight ${heavier(b.weight)}×`);
  if (a.fragility !== b.fragility) words.push(b.fragility ? 'Falls count' : 'Unbreakable');
  if (a.shoves !== b.shoves) words.push(b.shoves ? 'Shoves' : 'No shoves');
  if (a.air !== b.air) words.push(airWords(b.air));
  if (a.joints !== b.joints) words.push(b.joints ? 'Joints rub' : 'Joints as built');
  if (a.grip !== b.grip) words.push(`Grip ${100 * b.grip}%`);
  const count = (pull: World['pull'], of: number) => pull?.reduce((n, s) => n + Number(s === of), 0) ?? 0, slack = count(q, STRENGTH.slack), weak = count(q, STRENGTH.weak);
  if (slack !== count(p, STRENGTH.slack)) words.push(slack ? `${slack} slack` : 'None slack');
  if (weak !== count(p, STRENGTH.weak)) words.push(weak ? `${weak} weak` : 'None weak');
  return words.length ? words : p !== q ? ['Muscles'] : [];
}

/** Which of the two settings this is, if it is one of them. */
export const settingOf = (id: string, { limits, pull }: Pick<World, 'limits' | 'pull'>): Kind | null => (pull ? null : isFree(limits) ? 'free' : alike(limits, likeAnAnimal(id)) ? 'animal' : null);
export const SETTING_NAMES: Readonly<Record<Kind, string>> = { free: 'As built', animal: 'Like an animal', lame: 'Lame halfway', food: 'It has to eat', course: 'Hurdles and bars' };
/** The whole of it in one line, for the drawer when it is closed. */
export function inShort(id: string, world: Pick<World, 'limits' | 'pull'>, task: Task): string {
  const setting = settingOf(id, world), { energy, weight, fragility, shoves, air, joints, grip } = world.limits;
  if (setting === 'free' && task === 'walk') return SETTING_NAMES.free;
  const parts = [...(task === 'course' ? ['hurdles and bars'] : []), task === 'food' ? 'it has to eat' : energy === null ? 'endless energy' : `energy ${energy} a second`, weight === FREE.weight ? 'weight as built' : `${heavier(weight)}× as heavy`, fragility ? 'a fall ends its run' : 'unbreakable', ...(shoves ? ['shoves'] : []), ...(air === FREE.air ? [] : [airWords(air).toLowerCase()]), ...(joints ? ['joints that rub'] : []), ...(grip === 1 ? [] : [`${100 * grip}% of the grip`]), ...(world.pull ? ['not all muscles whole'] : [])];
  return `${setting ? SETTING_NAMES[setting] : 'Your own'}: ${parts.join(', ')}`;
}
