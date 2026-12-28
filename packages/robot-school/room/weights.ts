/** The networks' files, each fetched the first time its method is chosen. A page saved as one file carries them inside itself. */
import { bytesFrom } from '../core/bytes.ts';
import type { Actor } from '../core/episode.ts';
import { planner } from '../core/planner.ts';
import { Policy, readWeights } from '../core/policy.ts';
import type { Method } from '../core/spec.ts';

export type Learned = Exclude<Method, 'planner'>;
const asked = new Map<Learned, Promise<Policy>>();

async function fileOf(method: Learned): Promise<Uint8Array> {
  const inside = document.getElementById(`weights-${method}`)?.textContent;
  if (inside) return bytesFrom(inside.trim())!;
  const answer = await fetch(`${import.meta.env.BASE_URL}weights/${method}.rsw`);
  if (!answer.ok) throw new Error(`The network for this method did not arrive (${answer.status}).`);
  return new Uint8Array(await answer.arrayBuffer());
}
/** A method, ready to plan. A file that fails to arrive is asked for again the next time. */
export function actorFor(method: Learned): Promise<Policy>;
export function actorFor(method: Method): Promise<Actor>;
export function actorFor(method: Method): Promise<Actor> {
  if (method === 'planner') return Promise.resolve(planner);
  let policy = asked.get(method);
  if (!policy) { policy = fileOf(method).then((file) => new Policy(readWeights(file))); asked.set(method, policy); policy.catch(() => asked.delete(method)); }
  return policy;
}
