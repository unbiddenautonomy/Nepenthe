/** One name's book, its trades and the pressure they add up to, for as long as someone looks at them. */
import { batch, createEffect, createSignal, onCleanup, untrack, type Accessor } from 'solid-js';
import type { Level, Print } from '../contract/feed.ts';
import { PressureGauge, type Pressure } from '../desk/pressure.ts';
import { useShell } from '../shell/state.ts';

/** Levels of each side that are followed. The screen shows five of them until it is asked for the rest. */
export const DEEP = 20, FIVE = 5;
/** Trades kept in hand. */
const KEPT = 4000;
/** Above this pace nobody can follow each change, so panes draw a few times a second, and the tape gives a summary. */
export const TOO_FAST = 10;
const BEAT = 200;

export interface Book { bids: readonly Level[]; asks: readonly Level[]; all?: { bids: number; asks: number } | undefined }
const NONE: Book = { bids: [], asks: [] };

export function createBook(name: Accessor<string>, shown: Accessor<boolean>) {
  const at = useShell(), [book, setBook] = createSignal(NONE), [prints, setPrints] = createSignal<readonly Print[]>([]), [pressure, setPressure] = createSignal<Pressure>(), fast = () => at.clock().speed > TOO_FAST;
  createEffect(() => {
    if (!shown()) return;
    const gauge = new PressureGauge();
    let now = NONE, kept: Print[] = [], due: ReturnType<typeof setTimeout> | undefined;
    const draw = () => { due = undefined; batch(() => { setBook(now); setPrints(kept); setPressure(gauge.read()); }); };
    setBook(NONE); setPrints([]); setPressure(undefined);
    const stop = at.feed.subscribe({ ids: [name()], depth: DEEP, trades: true }, (all) => {
      let trades: Print[] = [];
      for (const u of all) { if (u.kind === 'depth') now = u; else if (u.kind === 'trades') trades = u.trades; }
      gauge.hear(at.feed.clock().time, now.bids, now.asks, trades);
      // The latest first, as a tape is read.
      if (trades.length) kept = [...trades.toReversed(), ...kept].slice(0, KEPT);
      if (!untrack(fast)) { clearTimeout(due); draw(); } else due ??= setTimeout(draw, BEAT);
    });
    onCleanup(() => { stop(); clearTimeout(due); });
  });
  return { book, prints, pressure, fast };
}
