import { createEffect, createMemo, splitProps, untrack, type JSX } from 'solid-js';

/**
 * A field for a number. While somebody types in it nothing else writes in it, however the market moves, and afterwards it shows what it
 * stands for. What was typed is handed over without its commas.
 */
export function Typed(p: {
  /** What it stands for, as it is written. */
  text: string;
  /** Hears of every key. */
  each?: (typed: string) => void;
  /** Hears of what was typed once the hand is done with it. */
  done?: (typed: string) => void;
  /** The arrow keys take it up and down, ten steps at a time with Shift. */
  step?: (by: number) => void;
  /** Enter ends the typing and leaves the field. */
  leaves?: boolean;
} & Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'value' | 'step' | 'onInput' | 'onChange' | 'onBlur' | 'onFocus' | 'onKeyDown'>): JSX.Element {
  const [mine, others] = splitProps(p, ['text', 'each', 'done', 'step', 'leaves']), text = createMemo(() => mine.text), bare = () => el.value.replaceAll(',', '').trim();
  let el!: HTMLInputElement, typing = false;
  const settle = () => { typing = false; el.value = untrack(text); };
  // One that is picked out to be typed over stays picked out.
  createEffect(() => { const to = text(); if (typing || el.value === to) return; el.value = to; if (document.activeElement === el) el.select(); });
  return (
    <input ref={el} inputmode="decimal" autocomplete="off" {...others} onFocus={() => { el.select(); }} onInput={() => { typing = true; mine.each?.(bare()); }} onChange={() => { mine.done?.(bare()); settle(); }} onBlur={settle}
      onKeyDown={(e) => {
        const way = { ArrowUp: 1, ArrowDown: -1 }[e.key];
        if (way && mine.step) { e.preventDefault(); mine.step(e.shiftKey ? way * 10 : way); settle(); }
        // Firefox and Safari would otherwise tell of the change a second time, by then with the old text.
        if (e.key === 'Enter' && mine.leaves) { e.preventDefault(); el.blur(); }
        if (e.key === 'Escape' && typing) { e.stopPropagation(); settle(); if (mine.leaves) el.blur(); }
      }} />
  );
}
