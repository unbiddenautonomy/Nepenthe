/**
 * The runs behind the question what energy, falls and weight change: each house creature in the world as it was built,
 * and living like an animal at its own weight. They keep to the Board's seeds, and leave what one behind a bar leaves.
 */
import { MAIN } from '../core/engine.ts';
import { FREE, type Limits } from '../core/world.ts';
import { house, likeAnAnimal } from '../zoo/house.ts';
import { LESSON } from '../zoo/lesson.ts';
import { SEEDS, type Group } from './plan.ts';

export const LIVES = ['free', 'animal'] as const;
export type Life = (typeof LIVES)[number];
export const livesAs = (life: Life, body: string): Limits => (life === 'free' ? FREE : likeAnAnimal(body));
export const lifeGroup = (body: string, life: Life): string => (life === 'free' ? `${body}_free` : `${body}_${likeAnAnimal(body).weight}_animal`);
export const LIFE_GROUPS: readonly Group[] = house.flatMap((body) => LIVES.map((life): Group => ({ id: lifeGroup(body.id, life), body, limits: livesAs(life, body.id), method: MAIN, brain: 'network', n: LESSON.n, generations: LESSON.generations, untilPassed: false, floors: false })));
export const LIFE_SEEDS = SEEDS;

/** What is measured of a run's last champion: how far it goes in the exam, and how it moves in one test. */
export const LIFE_MEASURES = ['lengths', 'air', 'cost', 'jolt'] as const;
export type LifeMeasure = (typeof LIFE_MEASURES)[number];
