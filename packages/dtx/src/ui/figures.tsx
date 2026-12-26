import { createSignal, Show, type JSX } from 'solid-js';
import { called, marked } from './mark.ts';

const forms = (lang: string) => ({ whole: new Intl.NumberFormat(lang), paise: new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) });
const LAKH = forms('en-IN'), MILLION = forms('en-US'), [lakh, setLakh] = createSignal(true);
/** 2,61,000 as most of India writes it, or 261,000. */
export const groupBy = (how: 'lakh' | 'million'): void => { setLakh(how === 'lakh'); };
const form = () => (lakh() ? LAKH : MILLION);
/** A true minus sign is as wide as a plus. */
export const count = (n: number): string => form().whole.format(n).replace('-', '−');
export const rupees = (n: number): string => form().paise.format(n).replace('-', '−');
export const signed = (n: number, show: (n: number) => string = rupees): string => `${n > 0 ? '+' : n < 0 ? '−' : ''}${show(Math.abs(n))}`;
/** A large count in few figures: 4.2 lakh, 1.35 crore, or 420K and 13.5M. */
export function brief(n: number): string {
  const steps: [number, string][] = lakh() ? [[1e7, ' cr'], [1e5, ' L'], [1e3, 'k']] : [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']], [by, word] = steps.find(([s]) => Math.abs(n) >= s) ?? [1, ''];
  const x = n / by;
  return `${by === 1 ? count(Math.round(n)) : x.toFixed(Math.abs(x) < 10 ? 2 : Math.abs(x) < 100 ? 1 : 0).replace('-', '−')}${word}`;
}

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

/** A figure that lights once when it changes. Nothing moves, and with less motion asked for a dot stands in for the light. */
export function Live(p: { of: number; class?: string; children: JSX.Element }): JSX.Element {
  let was = p.of, beat = 0;
  // Two copies of one animation take turns, because the same one does not start again by itself.
  const flash = (): string => { const now = p.of, way = now > was ? 'rose' : now < was ? 'fell' : ''; if (way) beat ^= 1; was = now; return way && `${way}-${beat}`; };
  return <span class={`live ${p.class ?? ''} ${flash()}`}>{p.children}</span>;
}

const Mark = (): JSX.Element => <Show when={marked()}><span class="tm">™</span></Show>;
/** The full name of a company, or of a sector. */
export const Real = (p: { name: string }): JSX.Element => <span>{p.name}<Mark /></span>;
/** An instrument's name. Whether it wears the mark is the feed's to say. Holding Alt over it, anywhere, opens its card. */
export function Name(p: { of: string }): JSX.Element {
  return <span class="name" data-id={p.of}>{called(p.of)}<Mark /></span>;
}
