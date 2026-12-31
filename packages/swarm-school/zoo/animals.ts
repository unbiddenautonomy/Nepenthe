/**
 * How hard four real animals were measured to push on the ground, for their weight, as Alexander gathered it in "The
 * maximum forces exerted by animals" (1985). The larger the animal, the less it pushes for its weight. So for each
 * creature there is a weight at which it pushes like one of them, and that is where the animal stands on the size bar.
 */
import type { Frame } from '../core/body.ts';
import { feetOf, pushOf } from '../core/gait.ts';
import type { World } from '../core/world.ts';

type Lives = Pick<World, 'limits' | 'pull'>;
export interface Animal {
  name: string; /** Its mass, where the measurement has one. */ mass?: string;
  /** How many times its own weight it pushed with, on how many of its hind feet, and what it was doing. */
  push: number; feet: 1 | 2; doing: 'jumping' | 'running';
  /** Who measured it, and where that can be read. */
  by: string; at: string;
}
/** From the strongest for its weight to the weakest. */
export const ANIMALS: readonly Animal[] = [
  { name: 'Bushbaby', mass: '250 g', push: 18, feet: 2, doing: 'jumping', by: 'Hall-Craggs, 1965', at: 'https://doi.org/10.1111/j.1469-7998.1965.tb01874.x' },
  { name: 'Hare', mass: '2.4 kg', push: 4.3, feet: 1, doing: 'running', by: 'Hildebrand, 1977', at: 'https://doi.org/10.2307/1379571' },
  { name: 'Dog', push: 3.2, feet: 2, doing: 'jumping', by: 'Alexander, 1974', at: 'https://doi.org/10.1111/j.1469-7998.1974.tb04134.x' },
  { name: 'Elephant', mass: '2,500 kg', push: 1, feet: 1, doing: 'running', by: 'Alexander and others, 1979', at: 'https://doi.org/10.1111/j.1469-7998.1979.tb03956.x' },
];

/** The weight at which this creature pushes like that animal: one foot against one foot, and two against two. One that stands on a single foot has no more than that. */
export const weightLike = (frame: Frame, world: Lives, { push, feet }: Animal): number => { const hind = Math.min(2, feetOf(frame).length); return (pushOf(frame, world) * world.limits.weight * Math.min(feet, hind)) / (hind * push); };
/** The neighbours in the list are at most 2.7 times apart, so within this factor of an animal's weight that animal is the closest. */
const NEAR = 1.65;
/** The animal that this creature is closest to in its world. Beyond the ends of the list it is none of them: 'stronger' for its weight than all, or 'weaker'. */
export function closest(frame: Frame, world: Lives): Animal | 'stronger' | 'weaker' {
  const off = (animal: Animal) => { const like = weightLike(frame, world, animal), { weight } = world.limits; return Math.max(like / weight, weight / like); };
  const best = ANIMALS.reduce((a, b) => (off(b) < off(a) ? b : a));
  return off(best) <= NEAR ? best : weightLike(frame, world, best) > world.limits.weight ? 'stronger' : 'weaker';
}
