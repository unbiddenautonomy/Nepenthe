/** What the page calls things. */
import type { Problem, Riddle } from '../core/feast/game.ts';
import type { Kind } from '../core/feast/spec.ts';
import type { Method } from '../core/spec.ts';

export const NAMES: Record<Method, string> = { flow: 'Flow matching', diffusion: 'Diffusion', regression: 'Plain regression', planner: 'Planner' };
export const PROBLEM_NAMES: Record<Problem, string> = { A: 'Thali', B: 'Thali and tumbler', C: 'Thali and spoon', D: 'Full tray', E: 'Table for two', F: 'Table for four', G: 'Table for eight', H: 'Through the gate', I: 'Swap sides', J: 'Glass in the doorway', K: 'The narrow shelf', L: 'The long way round', M: 'Sort the drawer' };
/** What each puzzle asks for. */
export const ASKS: Record<Riddle, string> = {
  H: 'Everything belongs on the other side of the wall, and there is one gap.',
  I: 'Two rooms with one door, and everything is in the wrong one.',
  J: 'A tumbler stands in the only door. It has to go first, and gently.',
  K: 'Three bowls on a shelf that is open at one end. What goes in first has to go to the back.',
  L: 'Two long walls, so the way is an S.',
  M: 'Four corners, one for each kind, and everything in a heap.',
};
export const KIND_NAMES: Record<Kind, string> = { thali: 'thali', katori: 'katori', spoon: 'spoon', tumbler: 'tumbler' };
