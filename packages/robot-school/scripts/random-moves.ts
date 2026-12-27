/** Moves that try to break the table: some jump about, some chase a thing, some press one into a wall or into another. */
import { stream } from '../core/rng.ts';
import { AT, type World } from '../core/world.ts';

export function wildMoves(seed: number): (w: World, move: number) => [number, number] {
  const next = stream(seed), every = [1, 5, 15, 40][seed % 4]!;
  let x = 0.5, y = 0.5;
  return (w, move) => {
    if (move % every === 0) {
      const at = [AT.thali, AT.spoon, AT.tumbler][Math.floor(next() * 3)]!, hard = 1 + 3 * next();
      if (w[at] === 1 && next() < 0.7) { x = w[AT.finger]! + (w[at + 1]! - w[AT.finger]!) * hard; y = w[AT.finger + 1]! + (w[at + 2]! - w[AT.finger + 1]!) * hard; } else { x = next() * 1.4 - 0.2; y = next() * 1.4 - 0.2; }
    }
    return [x, y];
  };
}
