import { Show, type JSX } from 'solid-js';

const whole = new Intl.NumberFormat('en-IN'), paise = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 2,61,000 and 1,386.40, grouped the Indian way. A true minus sign is as wide as a plus. */
export const count = (n: number): string => whole.format(n).replace('-', '−');
export const rupees = (n: number): string => paise.format(n).replace('-', '−');
export const signed = (n: number, show: (n: number) => string = rupees): string => `${n > 0 ? '+' : n < 0 ? '−' : ''}${show(Math.abs(n))}`;

/** A price with its paise dimmed. */
export function Price(p: { of: number }): JSX.Element {
  const parts = () => rupees(p.of).split('.') as [string, string];
  return <span class="num">{parts()[0]}<small>.{parts()[1]}</small></span>;
}

/** A change, which always carries a triangle and a sign beside its colour. */
export function Change(p: { of: number; show?: (n: number) => string; after?: string }): JSX.Element {
  const way = () => (p.of > 0 ? 'up' : p.of < 0 ? 'down' : 'flat');
  return <span class={`num change ${way()}`}><i aria-hidden="true" />{signed(p.of, p.show)}{p.after}</span>;
}

/** An instrument's name. The mark is set by the feed, and nothing else on a screen decides it. */
export function Name(p: { of: string; simulated: boolean }): JSX.Element {
  return <span class="name">{p.of}<Show when={p.simulated}><span class="tm">™</span></Show></span>;
}
