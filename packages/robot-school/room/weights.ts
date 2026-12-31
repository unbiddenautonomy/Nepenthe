/** The networks' files, each fetched the first time its method is chosen. A page saved as one file carries them inside itself. */
import { bytesFrom } from '../core/bytes.ts';
import type { Actor } from '../core/episode.ts';
import { drive } from '../core/feast/planner.ts';
import { FeastPolicy, readFeast } from '../core/feast/policy.ts';
import { onSmall, type Driver } from '../core/feast/run.ts';
import { planner } from '../core/planner.ts';
import { Policy, readWeights } from '../core/policy.ts';
import type { Method } from '../core/spec.ts';

export type Learned = Exclude<Method, 'planner'>;
/** Each file by its name. One that fails to arrive is asked for again the next time. */
const asked = new Map<string, Promise<unknown>>();
function once<T>(name: string, make: (file: Uint8Array) => T): Promise<T> {
  let answer = asked.get(name) as Promise<T> | undefined;
  if (!answer) { answer = fileOf(name).then(make); asked.set(name, answer); answer.catch(() => asked.delete(name)); }
  return answer;
}
async function fileOf(name: string): Promise<Uint8Array> {
  const inside = document.getElementById(`weights-${name}`)?.textContent;
  if (inside) return bytesFrom(inside.trim())!;
  const answer = await fetch(`${import.meta.env.BASE_URL}weights/${name}.rsw`);
  if (!answer.ok) throw new Error(`The network for this method did not arrive (${answer.status}).`);
  return new Uint8Array(await answer.arrayBuffer());
}
/** A method as it was taught on the small table. */
export function actorFor(method: Learned): Promise<Policy>;
export function actorFor(method: Method): Promise<Actor>;
export function actorFor(method: Method): Promise<Actor> { return method === 'planner' ? Promise.resolve(planner) : once(method, (file) => new Policy(readWeights(file))); }
/** A method, ready to plan on the small table or on the big ones, which have networks of their own. */
export async function driverFor(method: Method, big: boolean): Promise<Driver> {
  if (!big) return onSmall(await actorFor(method));
  return method === 'planner' ? drive : once(`feast-${method}`, (file) => new FeastPolicy(readFeast(file)));
}
