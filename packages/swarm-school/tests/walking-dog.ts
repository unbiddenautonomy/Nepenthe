/** The dog of the house, and the brain of its recorded lesson, with which it walks. */
import { houseRacer } from '../zoo/champions.ts';
import { house } from '../zoo/house.ts';

export const dog = house.find(({ id }) => id === 'hound')!;
export const { brain: champion } = houseRacer(dog);
