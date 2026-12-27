/** What a world and its changes are called on the page. */
import type { Floor } from '../core/ground.ts';
import { SPEC } from '../core/spec.ts';
import { FREE, isFree, STRENGTH, type Limits, type World } from '../core/world.ts';
import type { Kind } from '../zoo/lesson.ts';
import { likeAnAnimal } from '../zoo/house.ts';
import { FLOOR_NAMES } from './look.ts';

/** A floor in a word or two, such as "Tilt 5° up". */
export const floorWords = ({ kind, degrees = 0 }: Floor): string => (kind === 'tilt' ? `Tilt ${Math.abs(degrees)}°${degrees ? (degrees > 0 ? ' up' : ' down') : ''}` : FLOOR_NAMES[kind]);
/** "energy, falls and weight" */
export const list = (words: readonly string[]): string => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** How many times as heavy as the room was built: 1.5, 5, 10. */
export const heavier = (weight: number): string => { const times = weight / SPEC.world.gravity; return times < 4 ? times.toFixed(1).replace('.0', '') : times.toFixed(0); };
/** Each stop of a bar: the word at its end, and what it does, in a sentence. */
export const STOP_WORDS = {
  food: (food: Limits['food']) => (food === null ? ['Endless', 'Energy costs it nothing.'] : [String(food), `It is gone after ${food} body lengths, at an energy per distance of 1. Whoever spends less gets further.`]),
  weight: (weight: number) => (weight === FREE.weight ? ['As built', 'It is very strong for its weight, as only a tiny animal is.'] : [`${heavier(weight)}× as heavy`, `To a muscle, a larger body is a stronger pull of the ground: here ${weight}, and ${FREE.weight} as built.`]),
  fragility: (fragility: Limits['fragility']) => ([['Unbreakable', 'Falls cost it nothing.'], ['A fall ends its run', 'A fall is anything but a foot on the floor.'], ['So does a hard landing', 'Hard is faster than after a drop of half its height.']] as const)[fragility],
} as const;

/** What is different in the second world, in a word or two each. They stand at the line that marks the change. */
export function changes(was: World, now: World): string[] {
  const { limits: a, pull: p } = was, { limits: b, pull: q } = now, words: string[] = [], floor = floorWords(now.ground.floor);
  if (floor !== floorWords(was.ground.floor)) words.push(floor);
  if (a.food !== b.food) words.push(b.food === null ? 'Endless food' : `Food ${b.food}`);
  if (a.weight !== b.weight) words.push(b.weight === FREE.weight ? 'Weight as built' : `Weight ${heavier(b.weight)}×`);
  if (a.fragility !== b.fragility) words.push(['Unbreakable', 'Falls count', 'Hard landings count'][b.fragility]!);
  if (a.shoves !== b.shoves) words.push(b.shoves ? 'Shoves' : 'No shoves');
  const count = (pull: World['pull'], of: number) => pull?.reduce((n, s) => n + Number(s === of), 0) ?? 0, slack = count(q, STRENGTH.slack), weak = count(q, STRENGTH.weak);
  if (slack !== count(p, STRENGTH.slack)) words.push(slack ? `${slack} slack` : 'None slack');
  if (weak !== count(p, STRENGTH.weak)) words.push(weak ? `${weak} weak` : 'None weak');
  return words.length ? words : p !== q ? ['Muscles'] : [];
}

const same = (a: Limits, b: Limits) => a.food === b.food && a.weight === b.weight && a.fragility === b.fragility && a.shoves === b.shoves;
/** Which of the two settings this is, if it is one of them. */
export const settingOf = (id: string, { limits, pull }: Pick<World, 'limits' | 'pull'>): Kind | null => (pull ? null : isFree(limits) ? 'free' : same(limits, likeAnAnimal(id)) ? 'animal' : null);
export const SETTING_NAMES: Readonly<Record<Kind, string>> = { free: 'As built', animal: 'Like an animal', lame: 'Lame halfway' };
/** The whole of it in one line, for the drawer when it is closed. */
export function inShort(id: string, world: Pick<World, 'limits' | 'pull'>): string {
  const setting = settingOf(id, world), { food, weight, fragility, shoves } = world.limits;
  if (setting === 'free') return SETTING_NAMES.free;
  const parts = [food === null ? 'endless food' : `food ${food}`, weight === FREE.weight ? 'weight as built' : `${heavier(weight)}× as heavy`, ['unbreakable', 'a fall ends its run', 'a fall or a hard landing ends its run'][fragility]!, ...(shoves ? ['shoves'] : []), ...(world.pull ? ['not all muscles whole'] : [])];
  return `${setting ? SETTING_NAMES[setting] : 'Your own'}: ${parts.join(', ')}`;
}
