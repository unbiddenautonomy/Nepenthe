/** The recorded episodes, fetched only when the setting asks for them. */
import { readFloor, type Floor } from '../core/floor.ts';

export async function fetchFloor(): Promise<Floor> {
  const answer = await fetch(`${import.meta.env.BASE_URL}recorded/floor.bin`);
  if (!answer.ok) throw new Error(`The recorded episodes did not arrive (${answer.status}). Load the page again to try once more.`);
  return readFloor(new Uint8Array(await answer.arrayBuffer()));
}
