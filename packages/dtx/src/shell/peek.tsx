/** Hold Alt over any name, anywhere, and a card shows its day and its book. On a touch screen a long press does the same. */
import { createEffect, createSignal, onCleanup, onMount, Show, type JSX } from 'solid-js';
import type { Candle, Level } from '../contract/feed.ts';
import { Depth } from '../panes/quote.tsx';
import { Change, Name, Price, Real } from '../ui/figures.tsx';
import { useShell } from './state.ts';

const line = (bars: Candle[], w: number, h: number): string => { const c = bars.map((b) => b.close), low = Math.min(...c), tall = Math.max(...c) - low || 1; return c.map((v, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, c.length - 1) * w).toFixed(1)} ${(h - 2 - (v - low) / tall * (h - 4)).toFixed(1)}`).join(''); };

export function Peek(): JSX.Element {
  const at = useShell(), [on, setOn] = createSignal<{ id: string; x: number; y: number }>();
  let over: Element | null = null, alt = false, press: ReturnType<typeof setTimeout> | undefined;
  const see = () => { const el = over?.closest<HTMLElement>('[data-id]'), id = el?.dataset['id']; if (!alt || !el || !id || !at.has(id)) { setOn(undefined); return; } const r = el.getBoundingClientRect(); setOn({ id, x: Math.min(r.left, innerWidth - 296), y: r.bottom + 268 > innerHeight ? Math.max(6, r.top - 266) : r.bottom + 6 }); };
  onMount(() => {
    const move = (e: PointerEvent) => { over = e.target as Element; const now = e.altKey; if (e.pointerType === 'mouse' && now !== alt) alt = now; if (alt) see(); clearTimeout(press); };
    const key = (e: KeyboardEvent) => { if (e.key !== 'Alt') return; const down = e.type === 'keydown'; if (down) { e.preventDefault(); if (document.activeElement?.querySelector('[data-id]') && !over?.closest('[data-id]')) over = document.activeElement.querySelector('[aria-selected=true] [data-id]') ?? document.activeElement.querySelector('[data-id]'); } alt = down; see(); };
    const touch = (e: PointerEvent) => { if (e.pointerType === 'mouse') return; over = e.target as Element; press = setTimeout(() => { alt = true; see(); }, 450); }, lift = (e: PointerEvent) => { if (e.pointerType === 'mouse') return; clearTimeout(press); alt = false; see(); }, away = () => { alt = false; setOn(undefined); };
    addEventListener('pointermove', move); addEventListener('keydown', key); addEventListener('keyup', key); addEventListener('pointerdown', touch); addEventListener('pointerup', lift); addEventListener('pointercancel', lift); addEventListener('blur', away);
    onCleanup(() => { removeEventListener('pointermove', move); removeEventListener('keydown', key); removeEventListener('keyup', key); removeEventListener('pointerdown', touch); removeEventListener('pointerup', lift); removeEventListener('pointercancel', lift); removeEventListener('blur', away); clearTimeout(press); });
  });
  return <Show when={on()?.id} keyed>{(id) => <Card id={id} place={() => on() ?? { x: 0, y: 0 }} />}</Show>;
}

function Card(p: { id: string; place: () => { x: number; y: number } }): JSX.Element {
  const at = useShell(), i = at.instrument(p.id), quote = at.quoteOf(p.id), [bars, setBars] = createSignal<Candle[]>([]), [book, setBook] = createSignal<{ bids: Level[]; asks: Level[] }>();
  createEffect(() => {
    const { time } = at.feed.clock(), today = Math.floor(time / 86_400) * 86_400;
    let gone = false;
    void at.feed.candles(p.id, '5m', today, Infinity).then((c) => { if (!gone) setBars(c); });
    const stop = at.feed.subscribe({ ids: [p.id], depth: 5 }, (updates) => { for (const u of updates) if (u.kind === 'depth') setBook(u); });
    onCleanup(() => { gone = true; stop(); });
  });
  const change = () => { const q = quote(); return q ? (q.last / i.previousClose - 1) * 100 : 0; };
  return (
    <div class="peek" role="tooltip" style={{ left: `${p.place().x}px`, top: `${p.place().y}px` }}>
      <header><Name of={p.id} /><Show when={quote()}>{(q) => <><Price of={q().last / 100} /><Change of={change()} after="%" /></>}</Show></header>
      <p>{i.kind === 'index' ? 'Index' : <><Real name={i.name} />, <Real name={i.industry} /></>}</p>
      <Show when={bars().length > 1}><svg class="spark" classList={{ up: change() > 0, down: change() < 0 }} viewBox="0 0 250 56" preserveAspectRatio="none" aria-hidden="true"><path d={line(bars(), 250, 56)} vector-effect="non-scaling-stroke" /></svg></Show>
      <Show when={book()?.bids.length || book()?.asks.length}><Depth bids={book()!.bids} asks={book()!.asks} levels={5} /></Show>
    </div>
  );
}
