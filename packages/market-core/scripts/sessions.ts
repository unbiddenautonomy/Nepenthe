import type { Day } from '../src/calendar.ts';
import { LEVELS_ON } from '../src/rulebook.ts';
import { worldOf, type Session } from '../src/world/world.ts';

/** The nth session a measuring tool looks at. They run on through one world, because every new world has to be worked out from where the calendar begins. */
export function sessionOf(seed: string, n: number): { date: Day; place: number; session: Session } {
  const world = worldOf(seed), place = world.placeOf(LEVELS_ON) + n, session = world.session(place);
  return { date: session.date, place, session };
}
