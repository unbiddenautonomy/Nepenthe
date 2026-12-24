import { makeDay } from './day.ts';
import { open } from './internal.ts';
import type { Headline, Input, Market, Stamped } from './public.ts';

/**
 * The same day without some of what happened in it. The gap between the two prices is the effect of what was left
 * out, because every other random draw is the same in both. A ghost never runs ahead of the day it shadows.
 */
export function openGhost(of: Market, leaveOut: (i: Stamped<Input>) => boolean, leaveOutLine: (h: Headline) => boolean = () => false): Market {
  const real = open(of);
  let copied = 0;
  const ghost = makeDay(real.day, { crowd: real.settings, leaveOutLine }), { add } = open(ghost);
  const catchUp = (tick: number) => {
    while (copied < real.log.length) { const i = real.log[copied++]!; if (!leaveOut(i)) add(i); }
    ghost.step(Math.min(tick, of.view.tick) - ghost.view.tick);
  };
  catchUp(of.view.tick);
  const shadow: Market = {
    view: ghost.view, inputs: ghost.inputs, hash: ghost.hash,
    submit() { throw new Error('A ghost follows its day, and takes no inputs of its own'); },
    step(ticks) { catchUp(ghost.view.tick + ticks); },
  };
  real.share(shadow, ghost);
  return shadow;
}
