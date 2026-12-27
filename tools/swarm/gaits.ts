/** The gait of a trained house creature in plain numbers, so that Node and a browser can be compared to the bit. */
import { frameOf, type Body } from '../../packages/swarm-school/core/body.ts';
import { gaitOf } from '../../packages/swarm-school/core/gait.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { worldOf } from '../../packages/swarm-school/core/world.ts';
import { houseRacer } from '../../packages/swarm-school/zoo/champions.ts';

export function gaitNumbers(body: Body): number[] {
  const { kind, brain } = houseRacer(body), { falls, ...rest } = gaitOf(frameOf(body), worldOf(groundOf({ kind: 'flat' })), kind, brain);
  return [...Object.values(rest).map((n) => n ?? -1), ...falls.map((f) => f.reduce((sum, on, step) => sum + on * step, 0))];
}
