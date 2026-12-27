import { open } from './internal.ts';
import type { Headline, Input, Market, Stamped } from './public.ts';

/**
 * The same day without some of what happened in it. The gap between the two prices is the effect of what was left
 * out, because every other random draw is the same in both. A ghost never runs ahead of the day it shadows.
 *
 * It starts as a copy of the day just before the first thing left out, so a ghost of what has only just happened is ready at once.
 * It comes caught up with its day, unless `caughtUp` is false: then it stands where the two part, and is stepped on from there.
 */
export function openGhost(of: Market, leaveOut: (i: Stamped<Input>) => boolean, leaveOutLine: (h: Headline) => boolean = () => false, caughtUp = true): Market {
  const real = open(of).state, lines = real.news.find(leaveOutLine), first = real.log.find(leaveOut)?.tick ?? Infinity;
  const ghost = of.fork(Math.min(of.view.tick, first, lines.from)), inside = open(ghost), { state } = inside;
  state.news.leaveOut(lines.ids);
  let copied = state.log.length;
  const catchUp = (tick: number) => {
    while (copied < real.log.length) { const i = real.log[copied++]!; if (!leaveOut(i)) state.add(i); }
    ghost.step(Math.min(tick, of.view.tick) - ghost.view.tick);
  };
  if (caughtUp) catchUp(of.view.tick);
  const shadow: Market = {
    ...ghost,
    submit() { throw new Error('A ghost follows its day, and takes no inputs of its own'); },
    step(ticks) { catchUp(ghost.view.tick + ticks); },
    fork() { throw new Error('A ghost follows its day, and has no other way to go'); },
  };
  inside.share(shadow, inside);
  return shadow;
}
