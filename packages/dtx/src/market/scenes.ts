import openingDrive from './scenes/the-opening-drive.json' with { type: 'json' };
import trueOrFalse from './scenes/true-or-false.json' with { type: 'json' };
import tradeTheNumber from './scenes/trade-the-number.json' with { type: 'json' };
import { readScene, type Scene, type Take } from './scene.ts';

/** Every scene there is, in the order they are offered. A new one is a new file and a line here. */
export const SCENES: readonly Scene[] = [tradeTheNumber, trueOrFalse, openingDrive].map(readScene);

export function taken(id: string, take: number): { scene: Scene; take: Take } {
  const scene = SCENES.find((s) => s.id === id), dealt = scene?.takes[take];
  if (!scene || !dealt) throw new RangeError(`There is no scene ${id} with a day ${take + 1}`);
  return { scene, take: dealt };
}
