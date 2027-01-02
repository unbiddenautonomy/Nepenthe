/** The pieces every phone screen shares: a sheet that rises, a number with two large keys, and a slide that sends. */
import { createSignal, onCleanup, onMount, type JSX } from 'solid-js';
import { Icon } from '../ui/icons.tsx';
import { Typed } from '../ui/typed.tsx';

/** How far a sheet is pulled before it lets go, in pixels. */
const PULL = 40;
/** Rises over a screen. It closes on its cross, on a pull down, on Escape and on a tap outside, and gives the keyboard back. */
export function Sheet(p: { title: string; about?: JSX.Element; close: () => void; class?: string; /** Leaves the screen above it in use. */ open?: boolean; children: JSX.Element }): JSX.Element {
  let from = 0, el!: HTMLElement, pulled: { x: number; y: number } | undefined;
  // Its header may be out of a thumb's reach, so a pull on any part of it that is scrolled to its top puts it away too.
  onMount(() => {
    const off = new AbortController(), how = { passive: true, signal: off.signal };
    el.addEventListener('touchstart', (e) => {
      const [t] = e.touches, on = e.target as Element;
      let free = e.touches.length === 1 && !on.closest('header,input,.slide,.choice');
      for (let n: Element | null = on; free && n && n !== el.parentElement; n = n.parentElement) if (n.scrollTop > 0) free = false;
      pulled = free ? { x: t!.clientX, y: t!.clientY } : undefined;
    }, how);
    el.addEventListener('touchend', (e) => { const [t] = e.changedTouches; if (pulled && t && t.clientY - pulled.y > 2 * PULL && t.clientY - pulled.y > 2 * Math.abs(t.clientX - pulled.x)) p.close(); pulled = undefined; }, how);
    el.addEventListener('touchcancel', () => { pulled = undefined; }, how);
    onCleanup(() => off.abort());
  });
  onMount(() => { const before = document.activeElement as HTMLElement | null; el.focus({ preventScroll: true }); onCleanup(() => { if (el.contains(document.activeElement) || document.activeElement === document.body) before?.focus?.({ preventScroll: true }); }); });
  return (
    <section ref={el} class={`rising ${p.class ?? ''}`} role="dialog" aria-modal={!p.open} aria-label={p.title} tabindex="-1" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); p.close(); } }}>
      <header onPointerDown={(e) => { from = e.clientY; if (!(e.target as Element).closest('button')) e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={(e) => { if (e.clientY - from > PULL) p.close(); }}>
        <h2>{p.title}</h2>{p.about}<button class="close" aria-label="Close" onClick={() => p.close()}><Icon of="close" /></button>
      </header>
      {p.children}
    </section>
  );
}

export function Stepper(p: { label: string; id: string; value: string; step: (way: 1 | -1) => void; type: (text: string) => void; off?: boolean; aside?: string | undefined; blank?: string }): JSX.Element {
  const key = (way: 1 | -1) => <button aria-label={`${way < 0 ? 'Less' : 'More'}, ${p.label.toLowerCase()}`} disabled={p.off} onClick={() => p.step(way)}><Icon of={way < 0 ? 'minus' : 'plus'} /></button>;
  return (
    <div class="stepper"><label for={p.id}>{p.label}{p.aside ? <small class="num"> {p.aside}</small> : null}</label>
      <span class="keyed">{key(-1)}<Typed id={p.id} disabled={p.off} placeholder={p.blank ?? ''} text={p.value} done={p.type} leaves />{key(1)}</span></div>
  );
}

/** Sends only when it is carried the whole way across, so a stray tap cannot. From a keyboard, Enter sends. */
export function Slide(p: { words: string; side: string; send: () => void }): JSX.Element {
  const [far, setFar] = createSignal(0), [held, setHeld] = createSignal(false), WHOLE = 0.92, KNOB = 56;
  let track!: HTMLDivElement, from = 0;
  const room = () => track.clientWidth - KNOB;
  const end = () => { if (!held()) return; setHeld(false); const sent = far() > WHOLE; setFar(0); if (sent) p.send(); };
  return (
    <div class="slide" data-side={p.side} classList={{ held: held() }} ref={track} style={{ '--px': `${far() * (track ? room() : 0)}px` }}>
      <span class="words" aria-hidden="true">{p.words}</span>
      <button aria-label={`${p.words}. Slide across, or press Enter`} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); p.send(); } }}
        onPointerDown={(e) => { from = e.clientX; setHeld(true); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (held()) setFar(Math.max(0, Math.min(1, (e.clientX - from) / room()))); }} onPointerUp={end} onPointerCancel={() => { setHeld(false); setFar(0); }}>
        <Icon of="right" /><Icon of="right" /></button>
    </div>
  );
}
