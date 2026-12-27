/**
 * A lesson and a layout number to a starting table. The tray lies near the middle, a little turned, with its two
 * outlines empty, and the objects lie around it. A layout is drawn again from the start until everything is clear of
 * everything else.
 */
import { pcg, stream } from './rng.ts';
import { disc, gap, RADIUS, spoonAt, wallGap, type Placed } from './shapes.ts';
import { has, LESSONS, SPEC, type Lesson } from './spec.ts';
import { distances } from './task.ts';
import { AT, blank, put, type World } from './world.ts';

const { tray, layout: apart } = SPEC;

/** Why a tumbler is where it is: between a thing and where it has to go, or anywhere. */
export type InTheWay = 'thali' | 'finger' | 'nothing';

export interface Drawn { world: World; tumbler: InTheWay | null }

export function draw(lesson: Lesson, layout: number): Drawn {
  const next = stream(pcg((Math.imul(layout, 4) + LESSONS.indexOf(lesson)) >>> 0)), from = (low: number, high: number) => low + (high - low) * next();
  // What the tumbler is in the way of is settled first, so that a hard case is not quietly drawn again as an easy one.
  const pick = next(), way: InTheWay | null = has(lesson, 'tumbler') ? (pick < 1 / 3 ? 'thali' : pick < 2 / 3 ? 'finger' : 'nothing') : null;
  for (;;) {
    const cx = from(tray.fromX, tray.toX), cy = from(tray.fromY, tray.toY), t = from(-tray.turn, tray.turn), n = 1 + t * t, cos = (1 - t * t) / n, sin = (2 * t) / n;
    // The spoon lies to the right of the thali with its bowl away from the visitor, as on any table.
    const goal = disc(cx + tray.thali * cos, cy + tray.thali * sin, RADIUS.thali), rest = spoonAt(cx + tray.spoon * cos, cy + tray.spoon * sin, sin, -cos);
    const world = blank(), placed: Placed[] = [];
    const lies = (shape: Placed, clear: number, wall: number, outlines: readonly Placed[]) => wallGap(shape) >= wall && placed.every((other) => gap(shape, other) >= clear) && outlines.every((other) => gap(shape, other) >= clear);
    const outlines = has(lesson, 'spoon') ? [goal, rest] : [goal];

    const thali = disc(from(0, 1), from(0, 1), RADIUS.thali);
    if (!lies(thali, apart.clear, apart.wall, outlines.slice(1)) || Math.sqrt((thali.x - goal.x) * (thali.x - goal.x) + (thali.y - goal.y) * (thali.y - goal.y)) < apart.journey + RADIUS.thali) continue;
    placed.push(thali);
    put(world, 'thali', thali.x, thali.y);
    if (has(lesson, 'spoon')) {
      const dx = from(-1, 1), dy = from(-1, 1), size = Math.sqrt(dx * dx + dy * dy);
      if (size > 1 || size < 0.1) continue;
      const spoon = spoonAt(from(0, 1), from(0, 1), dx / size, dy / size);
      if (!lies(spoon, apart.clear, apart.wall, outlines)) continue;
      placed.push(spoon);
      put(world, 'spoon', spoon.x, spoon.y, spoon.cos, spoon.sin);
    }
    const finger = disc(from(0, 1), from(0, 1), RADIUS.finger);
    if (!lies(finger, apart.clear, apart.clear, [])) continue;
    if (way) {
      const [ax, ay, bx, by] = way === 'thali' ? [thali.x, thali.y, goal.x, goal.y] : [finger.x, finger.y, ...behind(thali, goal)], along = from(0.3, 0.7), aside = from(-apart.aside, apart.aside), far = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      const tumbler = way === 'nothing' ? disc(from(0, 1), from(0, 1), RADIUS.tumbler) : disc(ax + (bx - ax) * along - ((by - ay) / far) * aside, ay + (by - ay) * along + ((bx - ax) / far) * aside, RADIUS.tumbler);
      if (!lies(tumbler, apart.tumbler, apart.wall, outlines) || gap(tumbler, finger) < apart.clear) continue;
      put(world, 'tumbler', tumbler.x, tumbler.y);
    }
    world[AT.finger] = finger.x; world[AT.finger + 1] = finger.y; world[AT.target] = finger.x; world[AT.target + 1] = finger.y;
    [goal.x, goal.y, rest.x, rest.y, rest.cos, rest.sin].forEach((v, i) => { world[AT.thaliGoal + i] = v; });
    const far = distances(world);
    world[AT.thaliFar] = far.thali; world[AT.spoonFar] = far.spoon;
    return { world, tumbler: way };
  }
}

export const start = (lesson: Lesson, layout: number): World => draw(lesson, layout).world;

/** Where the fingertip has to be to push a thali straight at a point. */
export function behind(thali: { x: number; y: number }, goal: { x: number; y: number }): [number, number] {
  const dx = goal.x - thali.x, dy = goal.y - thali.y, far = Math.sqrt(dx * dx + dy * dy) || 1, back = RADIUS.thali + RADIUS.finger;
  return [thali.x - (dx / far) * back, thali.y - (dy / far) * back];
}
