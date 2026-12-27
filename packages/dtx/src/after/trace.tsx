/** A name's price beside what it was worth, with the visitor's own trades and what was said along the way. */
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show, type JSX } from 'solid-js';
import type { Time } from '../contract/feed.ts';
import type { Settled, Xray } from '../contract/xray.ts';
import { KINDS } from '../contract/xray.ts';
import { timeText } from '../desk/table.ts';
import { SOURCES, Told } from '../shell/stage.tsx';
import { useShell } from '../shell/state.ts';
import { count, Price, rupees } from '../ui/figures.tsx';
import { named } from '../ui/mark.ts';
import type { Taken } from '../desk/taken.ts';
import { apart } from './parts.tsx';

export const SO = { yes: 'True', no: 'Made up', open: 'Claims nothing' } as const;
export const soOf = (l: Pick<Settled, 'true'>): keyof typeof SO => (l.true === undefined ? 'open' : l.true ? 'yes' : 'no');

/** Room for the marks above, the hours below and the prices beside, in pixels. */
const TOP = 26, FOOT = 20, SIDE = 62, NARROW = 54;
/** Steps a scale of prices or of time may have. */
const ROUND = [1, 2, 2.5, 5, 10], MINUTES = [1, 2, 5, 10, 15, 30, 60];
/** How near a mark counts as under the pointer, in pixels. */
const NEAR = 7;

function ticks(low: number, high: number, about: number): number[] {
  const rough = (high - low) / about, ten = 10 ** Math.floor(Math.log10(rough)), step = ROUND.map((r) => r * ten).find((s) => s >= rough) ?? 10 * ten;
  return Array.from({ length: Math.floor(high / step) - Math.ceil(low / step) + 1 }, (_, i) => (Math.ceil(low / step) + i) * step);
}

export function Trace(p: { id: string; xray: Xray; taken: readonly Taken[]; time: Time | undefined; look: (time: Time | undefined) => void; whole?: boolean; phone?: boolean }): JSX.Element {
  const at = useShell(), told = () => at.review!.trace(p.id)(), [size, setSize] = createSignal({ w: 0, h: 0 });
  let box!: HTMLDivElement;
  onMount(() => { const see = new ResizeObserver(([e]) => { setSize({ w: Math.floor(e!.contentRect.width), h: Math.floor(e!.contentRect.height) }); }); see.observe(box); onCleanup(() => see.disconnect()); });
  const opens = at.about.day.find((s) => s.phase === 'trading')?.from ?? at.about.day[0]!.from, from = () => (p.whole ? Math.min(opens, p.xray.from) : p.xray.from), to = () => Math.max(p.xray.to, from() + 60);
  const mine = createMemo(() => p.taken.filter((t) => t.instrument === p.id)), said = createMemo(() => p.xray.lines.filter((l) => l.instrument === p.id && l.id !== undefined && l.time >= from() && l.time <= to()));
  const side = () => (p.phone ? NARROW : SIDE), wide = () => Math.max(1, size().w - side()), tall = () => Math.max(1, size().h - TOP - FOOT);
  const points = createMemo(() => { const t = told(); if (!t) return []; const first = Math.max(0, Math.round((from() - t.from) / t.every)); return t.price.slice(first, Math.floor((to() - t.from) / t.every) + 1).map((px, i) => ({ time: t.from + (first + i) * t.every, px, worth: t.worth[first + i]! })); });
  const range = createMemo(() => { const all = [...points().flatMap((x) => [x.px, x.worth]), ...mine().map((t) => t.px)]; if (!all.length) return { low: 0, high: 1 }; const low = all.reduce((a, b) => Math.min(a, b)), high = all.reduce((a, b) => Math.max(a, b)), room = Math.max((high - low) * 0.07, 5); return { low: low - room, high: high + room }; });
  const x = (t: Time) => (t - from()) / (to() - from()) * wide(), y = (px: number) => TOP + (range().high - px) / (range().high - range().low) * tall();
  // No more points than there are pixels, and each the last of its stretch.
  const drawn = createMemo(() => { const all = points(), by = Math.max(1, Math.ceil(all.length / wide())); return by === 1 ? all : all.filter((_, i) => i % by === by - 1 || i === all.length - 1); });
  const line = (of: 'px' | 'worth') => drawn().map((d, i) => `${i ? 'L' : 'M'}${x(d.time).toFixed(1)} ${y(d[of]).toFixed(1)}`).join('');
  const gap = () => { const d = drawn(); return d.length ? `${line('px')}${d.toReversed().map((q) => `L${x(q.time).toFixed(1)} ${y(q.worth).toFixed(1)}`).join('')}Z` : ''; };
  const prices = () => ticks(range().low, range().high, p.phone ? 3 : 4), hours = () => { const by = 60 * (MINUTES.find((m) => (to() - from()) / 60 / m * 54 <= wide()) ?? 60), first = Math.ceil(from() / by) * by; return Array.from({ length: Math.floor((to() - first) / by) + 1 }, (_, i) => first + i * by).filter((t) => x(t) > 16 && x(t) < wide() - 14); };
  const spot = createMemo(() => { const t = p.time, all = points(); return t === undefined || !all.length ? undefined : all.reduce((a, b) => (Math.abs(b.time - t) < Math.abs(a.time - t) ? b : a)); });
  const near = (t: Time) => { const s = p.time; return s !== undefined && Math.abs(x(t) - x(s)) < NEAR; };
  const seen = () => ({ trades: mine().filter((t) => near(t.time)).slice(0, 3), lines: said().filter((l) => near(l.time)).slice(0, 2) });
  const move = (e: PointerEvent) => { const r = box.getBoundingClientRect(), t = from() + (e.clientX - r.left) / wide() * (to() - from()), marks = [...mine(), ...said()].map((m) => m.time), close = marks.length ? marks.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a)) : undefined; p.look(close !== undefined && Math.abs(x(close) - x(t)) < NEAR ? close : Math.max(from(), Math.min(to(), t))); };
  const key = (e: KeyboardEvent) => { const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: -12, PageDown: 12 }[e.key], every = told()?.every ?? 5; if (e.key === 'Home') p.look(from()); else if (e.key === 'End') p.look(to()); else if (by) p.look(Math.max(from(), Math.min(to(), (p.time ?? from()) + by * every))); else return; e.preventDefault(); e.stopPropagation(); };
  // A moment that belongs to another stretch would leave the crosshair outside.
  createEffect(() => { const t = p.time; if (t !== undefined && (t < from() || t > to())) p.look(undefined); });
  const triangle = (t: Taken) => { const cx = x(t.time), cy = y(t.px), up = t.side === 'buy' ? 1 : -1; return `M${cx} ${cy - 6 * up}L${cx + 5.5} ${cy + 4.5 * up}L${cx - 5.5} ${cy + 4.5 * up}Z`; };
  const Telling = (q: { of: { time: Time; px: number; worth: number } }): JSX.Element => (
    <>
      <time class="num">{timeText(q.of.time, 'clock')}</time>
      <dl><div><dt><i class="of-price" />Price</dt><dd><Price of={q.of.px / 100} /></dd></div><div><dt><i class="of-worth" />Worth</dt><dd><Price of={q.of.worth / 100} /></dd></div></dl>
      <p>The price is <b>{apart(q.of.px, q.of.worth)}</b>.</p>
      <For each={seen().trades}>{(t) => <p>You {t.side === 'buy' ? 'bought' : 'sold'} <b class="num">{count(t.qty)}</b> {t.side === 'buy' ? 'from' : 'to'} {KINDS[t.from[0]!.kind].name.toLowerCase()}{t.from.length > 1 ? ' and others' : ''}.</p>}</For>
      <For each={seen().lines}>{(l) => <p><b>{SO[soOf(l)]}.</b> {SOURCES[l.source]}: <Told text={at.news().find((h) => h.id === l.id)?.text ?? ''} /></p>}</For>
    </>
  );
  return (
    <div class="trace" classList={{ tight: p.phone === true }}>
      <div class="whats"><span><i class="of-price" />Price</span><span><i class="of-worth" />What it was worth</span><Show when={mine().length}><span><svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path class="bought" d="M6 1.5 11 10H1z" /></svg>You bought</span><span><svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path class="sold" d="M6 10.5 1 2h10z" /></svg>You sold</span></Show></div>
      <div ref={box} class="plane" role="slider" tabindex="0" aria-label={`${named(p.id)}, its price and what it was worth`} aria-valuemin={from()} aria-valuemax={to()} aria-valuenow={p.time ?? to()} aria-valuetext={(() => { const s = spot() ?? points().at(-1); return s ? `${timeText(s.time, 'clock')}. Price ${rupees(s.px / 100)}, worth ${rupees(s.worth / 100)}` : 'Not known yet'; })()}
        onPointerDown={(e) => { move(e); if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={move} onPointerLeave={(e) => { if (e.pointerType === 'mouse') p.look(undefined); }} onKeyDown={key}>
        <Show when={size().w && points().length} fallback={<p class="quiet">{size().w ? 'Reading what it was worth' : ''}</p>}>
          <svg width={size().w} height={size().h} aria-hidden="true">
            <For each={prices()}>{(v) => <><path class="grid" d={`M0 ${y(v)}H${wide()}`} /><text class="axis" x={wide() + 6} y={y(v) + 4}>{rupees(v / 100)}</text></>}</For>
            <For each={hours()}>{(t) => <text class="axis middle" x={x(t)} y={size().h - 5}>{timeText(t, 'clock').slice(0, 5)}</text>}</For>
            <Show when={p.whole && p.xray.from > from()}><rect class="before" x="0" y={TOP} width={x(p.xray.from)} height={tall()} /></Show>
            <path class="gap" d={gap()} />
            <For each={said()}>{(l) => <path class="heard" d={`M${x(l.time)} ${TOP - 4}V${TOP + tall()}`} />}</For>
            <path class="of-price" d={line('px')} /><path class="of-worth" d={line('worth')} />
            <For each={mine()}>{(t) => <path class={`fill-mark ${t.side === 'buy' ? 'bought' : 'sold'}`} d={triangle(t)} />}</For>
            <For each={said()}>{(l) => <g class="so" data-so={soOf(l)} transform={`translate(${x(l.time) - 8} 2)`}><circle cx="8" cy="8" r="7" /><path d={{ yes: 'M4.8 8.3 7 10.5l4.3-4.8', no: 'M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8', open: 'M5.5 8h5' }[soOf(l)]} /></g>}</For>
            <Show when={spot()}>{(s) => <><path class="cross" d={`M${x(s().time)} ${TOP}V${TOP + tall()}`} /><circle class="on-worth" cx={x(s().time)} cy={y(s().worth)} r="4" /><circle class="on-price" cx={x(s().time)} cy={y(s().px)} r="4" /></>}</Show>
          </svg>
          <Show when={!p.phone && spot()}>{(s) => <div class="tip" classList={{ 'flip-left': x(s().time) > wide() * 0.5 }} style={{ '--x': `${x(s().time)}px` }}><Telling of={s()} /></div>}</Show>
        </Show>
      </div>
      {/* A finger covers what it points at, so a phone reads it out below. */}
      <Show when={p.phone && (spot() ?? points().at(-1))}>{(s) => <div class="readout"><Telling of={s()} /></div>}</Show>
    </div>
  );
}
