/** The scorecard of a session, kept up with the account for as long as something shows it. */
import { createEffect, createSignal, onCleanup, untrack, type Accessor } from 'solid-js';
import type { Paise, Time } from '../contract/feed.ts';
import { scoreOf, secondsOf, type Score } from '../desk/score.ts';
import type { Shell } from '../shell/state.ts';

/** Market seconds after which it is worked out again, and the least real milliseconds between two times. */
const EVERY = 5, APART = 500;

export function createScored(at: Shell, shown: Accessor<boolean>): Accessor<Score | undefined> {
  const [score, setScore] = createSignal<Score>(), prices = new Map<string, [Time, Paise][]>();
  let last = 0, timer: ReturnType<typeof setTimeout> | undefined, busy = false, gone = false;
  async function work(): Promise<void> {
    busy = true;
    last = performance.now();
    const account = at.broker.account(), now = at.feed.clock().time, opens = at.about.day[0]!.from, first = new Map<string, Time>((account.carried ?? []).map((c) => [c.instrument, opens]));
    for (const f of account.fills) if (!first.has(f.instrument)) first.set(f.instrument, f.time);
    // The last second that is known may not have been over, so it is read again.
    await Promise.all([...first].map(async ([id, from]) => { const known = prices.get(id) ?? [], since = known.at(-1)?.[0] ?? from, more = secondsOf(await at.feed.prints(id, since, now + 1)); prices.set(id, [...known.filter(([t]) => t < since), ...more.map(([t, px]): [Time, Paise] => [t, px])]); }));
    busy = false;
    if (!gone) setScore(scoreOf(account, prices, now, opens));
  }
  const due = () => { clearTimeout(timer); timer = setTimeout(() => { if (busy) due(); else void work().catch(() => { busy = false; }); }, Math.max(0, last + APART - performance.now())); };
  createEffect(() => { if (!shown()) return; at.account().fills.length; at.stood(); Math.floor(at.clock().time / EVERY); untrack(due); });
  onCleanup(() => { gone = true; clearTimeout(timer); });
  return score;
}
