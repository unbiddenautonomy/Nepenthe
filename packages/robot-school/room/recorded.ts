/** The recorded episodes, fetched only when the setting asks for them. They are of the small table. */
import type { Problem } from '../core/feast/game.ts';
import { onSmall, type Driver, type Episode } from '../core/feast/run.ts';
import { readFloor } from '../core/floor.ts';

export interface Recording { recorded: string; episodes: { episode: Episode; driver: Driver }[] }
export async function fetchFloor(): Promise<Recording> {
  const answer = await fetch(`${import.meta.env.BASE_URL}recorded/floor.bin`);
  if (!answer.ok) throw new Error(`The recorded episodes did not arrive (${answer.status}). Load the page again to try once more.`);
  const { recorded, episodes } = readFloor(new Uint8Array(await answer.arrayBuffer()));
  return { recorded, episodes: episodes.map(({ episode: { lesson, ...rest }, actor }) => ({ episode: { ...rest, problem: lesson as Problem, changes: [] }, driver: onSmall(actor) })) };
}
