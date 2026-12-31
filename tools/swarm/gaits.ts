/** What `zoo/gaits.json` keeps of a champion's gait: what the room's sentence about it is made from. */
export function championGait(link: string) {
  const read = readLink(link); if (!read.ok || !read.shared.brain) throw new Error('A champion cannot be read.');
  const { points, springs, mass, limits, pull, floor, brain } = read.shared, { distance, air, dragged, steps, ended } = gaitOf(frameOf({ v: 1, id: 'champion', name: 'Champion', points, springs, ...(mass && { mass }) }), worldOf(groundOf(floor), limits, pull), brain.kind, unpackBrain(brain)), short = (n: number) => Number(n.toFixed(3));
  return { distance: short(distance), air: short(air), dragged: short(dragged), steps, ended };
}

/** The gait of a trained house creature in plain numbers, so that Node and a browser can be compared to the bit. */
import { frameOf, type Body } from '../../packages/swarm-school/core/body.ts';
import { unpackBrain } from '../../packages/swarm-school/core/brain.ts';
import { gaitOf } from '../../packages/swarm-school/core/gait.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { readLink } from '../../packages/swarm-school/core/link.ts';
import { worldOf } from '../../packages/swarm-school/core/world.ts';
import { houseRacer } from '../../packages/swarm-school/zoo/champions.ts';

export function gaitNumbers(body: Body): number[] {
  const { kind, brain } = houseRacer(body), { falls, ended: _, ...rest } = gaitOf(frameOf(body), worldOf(groundOf({ kind: 'flat' })), kind, brain);
  return [...Object.values(rest).map((n) => n ?? -1), ...falls.map((f) => f.reduce((sum, on, step) => sum + on * step, 0))];
}
