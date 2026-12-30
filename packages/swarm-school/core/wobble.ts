/**
 * The wobble test. A body can pass every check and still shake itself apart once its muscles pull, so before a body
 * is taught, a few copies of it are driven at random for two seconds. The same body always gets the same answer.
 * And whether a body stands on its own legs, with muscles that do nothing.
 */
import { frameOf, type Body } from './body.ts';
import { groundOf } from './ground.ts';
import { stream } from './rng.ts';
import { MARK, marksAt, PLACE, rest, runnerFor, stateSize, STEP } from './sim.ts';
import { SPEC } from './spec.ts';
import { HOME, type Limits } from './world.ts';

/** `clamped` is the share of point-steps that may be at the speed limit, and `grown` how many times its length a body may reach. */
export const WOBBLE = { copies: 16, steps: 1000, seed: 1, clamped: 0.01, grown: 3 } as const;
export interface Wobble {
  ok: boolean;
  /** The share of point-steps at the speed limit, and the body's largest size against its length at rest. */
  clamped: number; grown: number;
  /** The point that was at the limit most often, or that flew furthest. */
  busiest: number;
}

/** The seconds that a body stays up by itself, of the eight that a test lasts. One that folds up has to learn to stand before it can walk. */
export function standsFor(body: Pick<Body, 'points' | 'springs' | 'mass'>, limits: Limits = HOME): number {
  const { tick, episode, dt } = SPEC.world, frame = frameOf({ v: 1, id: 'draft', name: 'Draft', ...body }), state = new Float32Array(stateSize(frame, 1)), none = new Float32Array(0), over = marksAt(frame) + MARK.over;
  const run = runnerFor(frame, groundOf({ kind: 'flat' }), 'one-layer', { drive: (_, signals) => { signals.fill(0); } }, { ...STEP, limits: { ...limits, shoves: false } }); let at = 0;
  for (rest(frame, state, 0); at < episode && !state[over]; at += tick) run(none, state, 0, at, tick);
  return at * dt;
}

/** Nothing ends a copy's run, or a body that falls at once would never be tried. */
export function wobble(body: Body, limits: Limits = HOME): Wobble {
  const frame = frameOf(body), { points } = frame, next = stream(WOBBLE.seed), hits = new Uint32Array(points), state = new Float32Array(stateSize(frame, 1));
  let hold = 1, grown = 0, far = 0, finite = true;
  // Every muscle pulls or pushes with all it has. The first copy changes its mind at every tick, and the last at every sixteenth.
  const drive = (step: number, signals: Float32Array) => { if ((step / SPEC.world.tick) % hold === 0) for (let m = 0; m < signals.length; m++) signals[m] = next() < 0.5 ? -1 : 1; };
  const after = () => {
    let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
    for (let p = 0, o = 0; p < points; p++, o += PLACE) {
      const x = state[o]!, y = state[o + 1]!;
      if (Math.abs(state[o + 2]!) >= STEP.topSpeed || Math.abs(state[o + 3]!) >= STEP.topSpeed) hits[p]!++;
      if (!(Math.abs(x) < 1e6 && Math.abs(y) < 1e6)) finite = false;
      left = Math.min(left, x); right = Math.max(right, x); low = Math.min(low, y); high = Math.max(high, y);
    }
    const size = Math.max(right - left, high - low) / frame.length;
    if (size > grown) {
      grown = size;
      let most = -1;
      for (let p = 0, o = 0; p < points; p++, o += PLACE) { const d = Math.max(Math.abs(state[o]! - (left + right) / 2), Math.abs(state[o + 1]! - (low + high) / 2)); if (d > most) { most = d; far = p; } }
    }
  };
  const run = runnerFor(frame, groundOf({ kind: 'flat' }), 'one-layer', { after, drive }, { ...STEP, limits: { ...limits, fragility: 0 } }), none = new Float32Array(0);
  for (let copy = 0; copy < WOBBLE.copies && finite; copy++) { hold = copy + 1; rest(frame, state, 0); run(none, state, 0, 0, WOBBLE.steps); }
  const clamped = hits.reduce((a, b) => a + b, 0) / (points * WOBBLE.steps * WOBBLE.copies), calm = clamped < WOBBLE.clamped;
  return { ok: finite && calm && grown <= WOBBLE.grown, clamped, grown, busiest: calm ? far : hits.indexOf(Math.max(...hits)) };
}
