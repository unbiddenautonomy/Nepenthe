/** What the X-ray and the scorecard have in common. */
import { createSignal, onCleanup, Show, type JSX } from 'solid-js';
import type { Paise } from '../contract/feed.ts';
import { useShell } from '../shell/state.ts';

/** Minutes and seconds, as a person would say them. */
export function lasting(seconds: number): string {
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h} h ${m} min` : m >= 10 ? `${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
}
/** A gap to what a share is worth, in words. */
export function apart(px: Paise, worth: number): string { const by = (px / worth - 1) * 100; return Math.abs(by) < 0.005 ? 'at its worth' : `${Math.abs(by).toFixed(2)}% ${by > 0 ? 'above' : 'below'} its worth`; }

/** Yes or no, by its shape as well as its colour. */
export const Sign = (p: { of: boolean | undefined }): JSX.Element => <svg class="sign" data-so={p.of === undefined ? 'open' : p.of ? 'yes' : 'no'} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="7" /><path d={p.of === undefined ? 'M5.5 8h5' : p.of ? 'M4.8 8.3 7 10.5l4.3-4.8' : 'M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8'} /></svg>;

/** A second press within this many milliseconds means it. */
const MEANT = 3500;
/** What cannot be taken back takes two presses. */
function twice(does: () => void): { asked: () => boolean; press: () => void } {
  const [asked, setAsked] = createSignal(false);
  let t: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(t));
  return { asked, press: () => { clearTimeout(t); setAsked(!asked()); if (asked()) t = setTimeout(() => setAsked(false), MEANT); else does(); } };
}
/** Ends a scene or a day of free play. The account closes with it. */
export function EndButton(p: { class?: string; done?: () => void }): JSX.Element {
  const at = useShell(), { asked, press } = twice(() => { p.done?.(); at.play?.end(); });
  return <Show when={at.play && at.stood() === 'on'}><button class={p.class ?? 'plain'} data-end onClick={press}>{at.scene ? (asked() ? 'Press again to finish' : 'Finish the scene here') : asked() ? 'Press again to end the day' : 'End the day here'}</button></Show>;
}
/** Free play begins again with a new account, and what the old one holds is gone. */
export function NewAccount(p: { class?: string }): JSX.Element {
  const at = useShell(), { asked, press } = twice(() => { at.stage?.afresh(); });
  return <Show when={at.stage && !at.scene}><button class={p.class ?? 'plain'} data-afresh onClick={press}>{asked() ? 'Press again to give this one up' : 'Begin again with a new account'}</button></Show>;
}
