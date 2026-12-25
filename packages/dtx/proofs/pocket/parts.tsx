/** The pieces every phone screen shares: a sheet that rises, a stepper, a slide that sends and a bar that leans. */
import { createSignal, type JSX } from 'solid-js';
import { Icon } from '../../src/ui/icons.tsx';
import type { Lean } from './sample.ts';

/** Rises over a screen. It closes on its cross, on a pull down, on Escape and on a tap outside. */
export function Sheet(p: { title: string; about?: JSX.Element; close: () => void; class?: string; children: JSX.Element }): JSX.Element {
  let from = 0;
  return (
    <section class={`sheet ${p.class ?? ''}`} role="dialog" aria-label={p.title} onKeyDown={(e) => { if (e.key === 'Escape') p.close(); }}>
      <header onPointerDown={(e) => { from = e.clientY; if (!(e.target as Element).closest('button')) e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={(e) => { if (e.clientY - from > 40) p.close(); }}>
        <h2>{p.title}</h2>{p.about}<button class="close" aria-label="Close" onClick={() => p.close()}><Icon of="close" /></button>
      </header>
      {p.children}
    </section>
  );
}

export function Stepper(p: { label: string; id: string; value: string; step: (way: 1 | -1) => void; type: (text: string) => void; off?: boolean }): JSX.Element {
  return (
    <div class="stepper"><label for={p.id}>{p.label}</label>
      <span class="box"><button aria-label={`Less, ${p.label.toLowerCase()}`} disabled={p.off} onClick={() => p.step(-1)}><Icon of="minus" /></button>
        <input id={p.id} inputMode="decimal" autocomplete="off" disabled={p.off} value={p.value} onChange={(e) => { p.type(e.currentTarget.value.replaceAll(',', '')); e.currentTarget.value = p.value; }} />
        <button aria-label={`More, ${p.label.toLowerCase()}`} disabled={p.off} onClick={() => p.step(1)}><Icon of="plus" /></button></span></div>
  );
}

/** Sends only when it is carried the whole way across, so a stray tap cannot. From a keyboard, Enter sends. */
export function Slide(p: { words: string; side: string; send: () => void }): JSX.Element {
  const [far, setFar] = createSignal(0), [held, setHeld] = createSignal(false);
  let track!: HTMLDivElement, from = 0;
  const room = () => track.clientWidth - 56, scale = () => track.getBoundingClientRect().width / track.offsetWidth;
  const end = () => { if (!held()) return; setHeld(false); if (far() > 0.92) p.send(); setFar(0); };
  return (
    <div class="slide" data-side={p.side} classList={{ held: held() }} ref={track} style={{ '--px': `${far() * (track ? room() : 0)}px` }}>
      <span class="words" aria-hidden="true">{p.words}</span>
      <button aria-label={`${p.words}. Slide across, or press Enter`} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); p.send(); } }}
        onPointerDown={(e) => { from = e.clientX; setHeld(true); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (held()) setFar(Math.max(0, Math.min(1, (e.clientX - from) / scale() / room()))); }} onPointerUp={end} onPointerCancel={() => { setHeld(false); setFar(0); }}>
        <Icon of="right" /><Icon of="right" /></button>
    </div>
  );
}

const PLAIN: Record<string, string> = { Waiting: 'orders resting', Changing: 'added and pulled', Done: 'trades paid for' };
/** One kind of evidence, leaning left for sellers or right for buyers. The thick bar is ten seconds and the thin one a minute. */
export function LeanBar(p: { of: string; at: Lean; short?: boolean }): JSX.Element {
  const bar = (n: number, thin: boolean) => <i classList={{ up: n > 0, down: n < 0, thin }} style={{ left: `${50 + Math.min(0, n) * 50}%`, width: `${Math.abs(n) * 50}%` }} />, [now, minute] = p.at;
  const words = () => (Math.abs(p.at[0]) < 0.08 ? 'even' : `${Math.round(Math.abs(p.at[0]) * 100)}% to ${p.at[0] > 0 ? 'buyers' : 'sellers'}`);
  return <div class="lean" classList={{ short: !!p.short }}><span>{p.of}{p.short ? null : <small>{PLAIN[p.of]}</small>}</span><span class="track" role="img" aria-label={`${p.of}: ${words()}`}>{bar(now, false)}{bar(minute, true)}</span>{p.short ? null : <b>{words()}</b>}</div>;
}
