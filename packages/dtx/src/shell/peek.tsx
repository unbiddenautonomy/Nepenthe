/** Hold Alt over any name, anywhere, and a card shows its day and its book. On a touch screen a long press does the same. */
import { createEffect, createSignal, onCleanup, onMount, Show, type JSX } from 'solid-js';
import type { Candle, Level } from '../contract/feed.ts';
import { createPulls, Pulls } from '../panes/crowd.tsx';
import { Depth } from '../panes/quote.tsx';
import { createSigns, SignCells } from '../panes/signs.tsx';
import { Change, Name, Price, Real } from '../ui/figures.tsx';
import { Spark } from '../ui/spark.tsx';
import { useShell } from './state.ts';

/** The most room a card takes, in pixels. */
const HIGH = 356;

export function Peek(): JSX.Element {
  const at = useShell(), [on, setOn] = createSignal<{ id: string; x: number; top?: string; bottom?: string }>();
  let over: Element | null = null, alt = false, press: ReturnType<typeof setTimeout> | undefined;
  /** The name itself, or the name of the row that is under the pointer. */
  const see = () => { const el = over?.closest<HTMLElement>('[data-id]') ?? over?.closest('[data-row]')?.querySelector<HTMLElement>('[data-id]'), id = el?.dataset['id']; if (!alt || !el || !id || !at.has(id)) { setOn(undefined); return; } const r = el.getBoundingClientRect(); setOn({ id, x: Math.max(6, Math.min(r.left, innerWidth - 296)), ...(r.bottom + HIGH <= innerHeight || r.top < innerHeight - r.bottom ? { top: `${Math.max(6, Math.min(r.bottom + 6, innerHeight - HIGH))}px` } : { bottom: `${Math.max(6, Math.min(innerHeight - r.top + 6, innerHeight - HIGH))}px` }) }); };
  /** The finger that held the card leaves a click behind. It was for the card, and not for what is under it. */
  const swallow = () => { const eat = (e: Event) => { e.preventDefault(); e.stopPropagation(); }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => { removeEventListener('click', eat, { capture: true }); }, 350); };
  onMount(() => {
    const move = (e: PointerEvent) => { over = e.target as Element; const now = e.altKey; if (e.pointerType === 'mouse' && now !== alt) alt = now; if (alt) see(); clearTimeout(press); };
    const key = (e: KeyboardEvent) => { if (e.key !== 'Alt') return; const down = e.type === 'keydown'; if (down) { e.preventDefault(); if (document.activeElement?.querySelector('[data-id]') && !over?.closest('[data-id]')) over = document.activeElement.querySelector('[aria-selected=true] [data-id]') ?? document.activeElement.querySelector('[data-id]'); } alt = down; see(); };
    const touch = (e: PointerEvent) => { if (e.pointerType === 'mouse') return; over = e.target as Element; press = setTimeout(() => { alt = true; see(); }, 450); }, lift = (e: PointerEvent) => { if (e.pointerType === 'mouse') return; clearTimeout(press); if (on()) swallow(); alt = false; see(); }, away = () => { alt = false; setOn(undefined); };
    addEventListener('pointermove', move); addEventListener('keydown', key); addEventListener('keyup', key); addEventListener('pointerdown', touch); addEventListener('pointerup', lift); addEventListener('pointercancel', lift); addEventListener('blur', away);
    onCleanup(() => { removeEventListener('pointermove', move); removeEventListener('keydown', key); removeEventListener('keyup', key); removeEventListener('pointerdown', touch); removeEventListener('pointerup', lift); removeEventListener('pointercancel', lift); removeEventListener('blur', away); clearTimeout(press); });
  });
  return <Show when={on()?.id} keyed>{(id) => <Card id={id} place={() => on() ?? { x: 0 }} />}</Show>;
}

function Card(p: { id: string; place: () => { x: number; top?: string; bottom?: string } }): JSX.Element {
  const at = useShell(), i = at.instrument(p.id), quote = at.quoteOf(p.id), [bars, setBars] = createSignal<Candle[]>([]), [book, setBook] = createSignal<{ bids: Level[]; asks: Level[] }>(), signs = createSigns(() => p.id, () => true), { pulls } = createPulls(() => p.id);
  createEffect(() => {
    const { time } = at.feed.clock(), today = Math.floor(time / 86_400) * 86_400;
    let gone = false;
    void at.feed.candles(p.id, '5m', today, Infinity).then((c) => { if (!gone) setBars(c); });
    const stop = at.feed.subscribe({ ids: [p.id], depth: 5 }, (updates) => { for (const u of updates) if (u.kind === 'depth') setBook(u); });
    onCleanup(() => { gone = true; stop(); });
  });
  const change = () => { const q = quote(); return q ? (q.last / i.previousClose - 1) * 100 : 0; };
  return (
    <div class="peek" role="tooltip" style={{ left: `${p.place().x}px`, top: p.place().top, bottom: p.place().bottom }}>
      <header><Name of={p.id} /><Show when={quote()}>{(q) => <><Price of={q().last / 100} /><Change of={change()} after="%" /></>}</Show></header>
      <p>{i.kind === 'index' ? (i.gauge ? 'Expected moves' : `Index of ${i.members!.length}`) : <><Real name={i.name} />, <Real name={i.industry} /></>}</p>
      <Show when={bars().length > 1}><Spark of={bars().map((b) => b.close)} way={change()} w={250} h={56} /></Show>
      <Show when={i.kind === 'share'} fallback={<Show when={i.members} fallback={<p>{i.gauge}</p>}><Pulls index={i} of={pulls()} each={3} /></Show>}><div class="signs small"><SignCells of={signs()} /></div></Show>
      <Show when={book()?.bids.length || book()?.asks.length}><Depth bids={book()!.bids} asks={book()!.asks} levels={3} /></Show>
    </div>
  );
}
