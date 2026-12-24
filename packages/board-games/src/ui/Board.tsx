/**
 * The board you touch. Real buttons, one for each place, sit over whichever picture is showing: the flat one drawn
 * here, or the 3D one behind it. Tap, drag, arrow keys and a screen reader all go through the same few calls.
 */
import { createMemo, createSignal, For, Show, type JSX } from 'solid-js';
import { sideName, squareName } from '@nepenthe/board-core/game';
import { area, BARS, dieSpot, extent, placeAt, spot, TAKEN, TRAYS, type Token } from '../layout.ts';
import type { Arrow, Session } from '../session.ts';
import type { Theme } from '../../themes/types.ts';
import { picture } from '../../themes/index.ts';
import { Face } from './Face.tsx';

export type Drag = { id: number; x: number; z: number };
/** Everything under a finger, the nearest first and the board itself last. */
export type Picker = (clientX: number, clientY: number) => { x: number; z: number }[];
type Point = { x: number; z: number };

export function placeName(s: Session, place: number) {
  if (s.id !== 'backgammon') return squareName(place);
  if (place >= TRAYS) return `${sideName((place - TRAYS) as 0 | 1)} tray`;
  if (place >= BARS) return `${sideName((place - BARS) as 0 | 1)} bar`;
  return `point ${s.turned() ? 24 - place : place + 1}`;
}

export function Board(p: { s: Session; theme: Theme; small: boolean; tall: boolean; solid: boolean; picker: () => Picker | null; drag: Drag | null; setDrag: (d: Drag | null) => void; cursor: number | null; setCursor: (n: number | null) => void; showLine: Arrow[] }) {
  const s = p.s, size = extent(s.id), W = size.wide + size.rim * 2, D = size.deep + size.rim * 2;
  let root!: HTMLDivElement;
  /** Turns board units to what the visitor sees: the far side near when turned, and a quarter turn on a tall phone. */
  const quarter = () => s.id === 'backgammon' && p.tall;
  const seen = (q: Point): Point => { const f = s.turned() ? -1 : 1, x = q.x * f, z = q.z * f; return quarter() ? { x: -z, z: x } : { x, z }; };
  const back = (q: Point): Point => { const f = s.turned() ? -1 : 1, x = quarter() ? q.z : q.x, z = quarter() ? -q.x : q.z; return { x: x * f, z: z * f }; };
  const w = () => (quarter() ? D : W), d = () => (quarter() ? W : D);
  const pct = (v: number, of: number) => `${(100 * v) / of}%`;
  const box = (x: number, z: number, bw: number, bd: number): JSX.CSSProperties => {
    const a = seen({ x, z }), b = seen({ x: x + bw, z: z + bd }), left = Math.min(a.x, b.x), top = Math.min(a.z, b.z);
    return { left: pct(left + w() / 2, w()), top: pct(top + d() / 2, d()), width: pct(Math.abs(b.x - a.x), w()), height: pct(Math.abs(b.z - a.z), d()) };
  };

  /** Places in the order the eye reads them, for arrow keys and screen readers. */
  const grid = createMemo(() => {
    const down = (hi: number) => Array.from({ length: 6 }, (_, i) => hi - i), upTo = (lo: number) => Array.from({ length: 6 }, (_, i) => lo + i);
    const rows = s.id === 'backgammon' ? [[...upTo(12), BARS + 1, ...upTo(18), TRAYS + 1], [...down(11), BARS, ...down(5), TRAYS]] : Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, f) => (7 - r) * 8 + f));
    return s.turned() ? rows.toReversed().map((r) => r.toReversed()) : rows;
  });
  const [home, setHome] = createSignal<number | null>(null);
  const stop = () => home() ?? s.ready()[0] ?? grid()[0]![0]!;
  const button = (place: number) => root.querySelector<HTMLButtonElement>(`[data-place="${place}"]`);
  const onKey = (e: KeyboardEvent) => {
    const at = Number((e.target as HTMLElement).dataset.place), rows = grid(), r = rows.findIndex((row) => row.includes(at)), c = rows[r]?.indexOf(at) ?? -1;
    if (r < 0) return;
    const arrows: Record<string, [number, number]> = quarter() ? { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowLeft: [1, 0], ArrowRight: [-1, 0] } : { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
    const by = arrows[e.key];
    if (by) { const next = rows[r + by[0]]?.[c + by[1]]; if (next !== undefined) { setHome(next); button(next)?.focus(); p.setCursor(next); } e.preventDefault(); return; }
    if (e.key === 'Escape') { s.drop(); e.stopPropagation(); }
    if (e.key === 'Home' || e.key === 'End') { const next = e.key === 'Home' ? rows[r]![0]! : rows[r]!.at(-1)!; setHome(next); button(next)?.focus(); p.setCursor(next); e.preventDefault(); }
  };

  // Pointer: a short press is a tap, a longer pull is a drag.
  let start: { x: number; y: number; place: number; id: number; lifted: boolean } | null = null;
  const under = (e: PointerEvent): Point[] => {
    if (p.solid && p.picker()) return p.picker()!(e.clientX, e.clientY);
    const r = root.getBoundingClientRect();
    return [back({ x: ((e.clientX - r.left) / r.width - 0.5) * w(), z: ((e.clientY - r.top) / r.height - 0.5) * d() })];
  };
  const placeOf = (e: PointerEvent, boardOnly = false) => {
    const all = under(e).map((q) => placeAt(s.id, q.x, q.z)), below = all.at(-1) ?? null, target = (n: number | null) => s.targets().some((t) => t.place === n);
    // A marked square, or a piece that can move, can still be tapped behind a tall one that cannot.
    return boardOnly || target(below) ? below : all.find((n) => n !== null && (target(n) || s.ready().includes(n))) ?? all[0] ?? null;
  };
  const onDown = (e: PointerEvent) => {
    if (e.button || start) return;
    const place = placeOf(e);
    if (place === null) return;
    e.preventDefault();
    p.setCursor(null);
    start = { x: e.clientX, y: e.clientY, place, id: e.pointerId, lifted: false };
    root.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    if (!start.lifted) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 7 || !s.lift(start.place)) return;
      start.lifted = true;
    }
    const q = under(e).at(-1), t = s.now().tokens.filter((x) => x.place === start!.place).sort((a, b) => b.order - a.order)[0];
    if (q && t) p.setDrag({ id: t.id, x: q.x, z: q.z });
  };
  const onUp = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    const { place, lifted } = start, pulled = Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 7, end = e.type === 'pointerup' ? placeOf(e, lifted) : null;
    start = null;
    p.setDrag(null);
    // Pulling at a piece that cannot move says why, like tapping it.
    if (!lifted) { if (end !== null && e.type === 'pointerup') s.tap(pulled ? place : end); return; }
    if (end === null || end === place) { s.drop(); return; }
    s.tap(end); s.drop();
  };

  const holding = (place: number) => s.now().tokens.filter((t) => t.place === place);
  const label = (place: number) => {
    const here = holding(place), t = here[0], what = !t ? 'empty' : s.id === 'backgammon' ? `${here.length} ${sideName(t.side)}` : `${sideName(t.side)} ${t.kind === 'crown' ? 'king' : t.kind}`;
    const target = s.targets().find((x) => x.place === place);
    return `${placeName(s, place)}, ${what}${s.picked() === place ? ', picked up' : target ? (target.takes ? ', can be taken' : ', can move here') : s.ready().includes(place) ? ', can move' : ''}`;
  };
  const counts = createMemo(() => { const m = new Map<number, number>(); for (const t of s.now().tokens) m.set(t.place, (m.get(t.place) ?? 0) + 1); return m; });
  const shows = (t: Token) => !(s.id !== 'backgammon' && t.place >= TAKEN);
  const style = (t: Token): JSX.CSSProperties => {
    const held = p.drag?.id === t.id, at = held ? p.drag! : spot(s.id, t, counts().get(t.place) ?? 1), q = seen(at), tray = s.id === 'backgammon' && t.place >= TRAYS;
    return { left: pct(q.x + w() / 2, w()), top: pct(q.z + d() / 2, d()), // A standing piece reaches into the square behind it, so the nearer row lies on top.
      'z-index': held ? 50 : s.id === 'backgammon' ? 1 + t.order : Math.round(q.z + 6) * 2 + t.order, transition: held ? 'none' : undefined, opacity: shows(t) ? 1 : 0, '--tilt': tray ? (quarter() ? 'scaleX(.34)' : 'scaleY(.34)') : 'none' } as JSX.CSSProperties;
  };
  const image = (name: string) => { const url = picture(p.theme.id, name, true); return url ? `url("${url}")` : 'none'; };
  const arrow = (a: Arrow) => {
    const mid = (place: number) => { const t: Token = { id: 0, side: 0, kind: 'man', place, order: Math.max(0, (counts().get(place) ?? 1) - 1) }; return seen(spot(s.id, t, counts().get(place) ?? 1)); }, f = mid(a.from), t = mid(a.to), len = Math.hypot(t.x - f.x, t.z - f.z) || 1, ux = (t.x - f.x) / len, uz = (t.z - f.z) / len;
    const n = (v: number) => v.toFixed(3), tip = { x: t.x - ux * 0.12, z: t.z - uz * 0.12 }, neck = { x: t.x - ux * 0.42, z: t.z - uz * 0.42 };
    return { shaft: `M${n(f.x)} ${n(f.z)}L${n(neck.x)} ${n(neck.z)}`, head: `M${n(tip.x)} ${n(tip.z)}L${n(neck.x - uz * 0.2)} ${n(neck.z + ux * 0.2)}L${n(neck.x + uz * 0.2)} ${n(neck.z - ux * 0.2)}Z` };
  };

  return (
    <div ref={root} class="board" classList={{ solid: p.solid, quarter: quarter() }} data-game={s.id} style={{ '--w': w(), '--d': d(), '--sq-light': image(p.theme.flat.squareLight), '--sq-dark': image(p.theme.flat.squareDark), '--bed': image(p.theme.flat.bed) } as JSX.CSSProperties}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div class="field" style={box(-size.wide / 2, -size.deep / 2, size.wide, size.deep)} />
      <div class="places" role="grid" aria-label={`${s.id} board`} onKeyDown={onKey} onFocusOut={() => p.setCursor(null)}>
        <For each={grid()}>{(row, r) => (
          <div role="row" aria-rowindex={r() + 1}>
            <For each={row}>{(place) => {
              const a = area(s.id, place), target = () => s.targets().find((t) => t.place === place);
              return (
                <button type="button" role="gridcell" class="place" data-place={place} tabindex={stop() === place ? 0 : -1} aria-label={label(place)} aria-selected={s.picked() === place}
                  style={box(a.x, a.z, a.w, a.d)} data-kind={s.id === 'backgammon' ? (place >= TRAYS ? 'tray' : place >= BARS ? 'bar' : 'point') : undefined}
                  classList={{ dark: s.id === 'backgammon' ? place % 2 === 0 : (place + (place >> 3)) % 2 === 0, up: s.id === 'backgammon' && (place < 12) !== s.turned(), picked: s.picked() === place, last: s.now().last.includes(place), ready: s.mustTake() && s.ready().includes(place), alarm: s.now().alarm === place, target: !!target(), takes: !!target()?.takes }}
                  onFocus={(e) => { setHome(place); if (e.currentTarget.matches(':focus-visible')) p.setCursor(place); }}
                  onClick={(e) => { if (e.detail === 0) s.tap(place); }}>
                  <Show when={target()}><i class="mark" aria-hidden="true" /></Show>
                </button>
              );
            }}</For>
          </div>
        )}</For>
      </div>
      <Show when={s.id !== 'backgammon'}>
        <div class="names" aria-hidden="true">
          <For each={[0, 1, 2, 3, 4, 5, 6, 7]}>{(i) => { const f = () => { const q = seen({ x: i - 3.5, z: s.turned() ? -4.31 : 4.31 }); return q; }, r = () => seen({ x: s.turned() ? 4.31 : -4.31, z: 3.5 - i }); return <><span style={{ left: pct(f().x + w() / 2, w()), top: pct(f().z + d() / 2, d()) }}>{'abcdefgh'[i]}</span><span style={{ left: pct(r().x + w() / 2, w()), top: pct(r().z + d() / 2, d()) }}>{i + 1}</span></>; }}</For>
        </div>
      </Show>
      <Show when={!p.solid}>
        <div class="tokens" aria-hidden="true">
          <For each={s.now().tokens.map((t) => t.id)}>{(id) => {
            const t = createMemo(() => s.now().tokens[id]!);
            return (
              <div class="token" classList={{ held: p.drag?.id === id }} style={style(t())}>
                <Face kind={t().kind} side={t().side} />
              </div>
            );
          }}</For>
        </div>
        <Show when={s.dice()?.shown}>
          <div class="dice" aria-hidden="true">
            <For each={s.dice()!.roll}>{(v, i) => {
              const at = () => { const dice = s.dice()!, side = dice.opening ? ((i() ? 1 : 0) as 0 | 1) : dice.side; return seen(dice.opening ? dieSpot(side, 0, 1) : dieSpot(side, i(), 2)); };
              return <div class="die" classList={{ spent: !s.dice()!.left.includes(v) }} style={{ left: pct(at().x + w() / 2, w()), top: pct(at().z + d() / 2, d()) }}><Pips n={v} /></div>;
            }}</For>
          </div>
        </Show>
        <svg class="arrows" viewBox={`${-w() / 2} ${-d() / 2} ${w()} ${d()}`} aria-hidden="true">
          <For each={[...p.showLine, ...(s.hint()?.arrows ?? [])]}>{(a) => { const g = () => arrow(a); return <g classList={{ faint: !!a.faint }}><path d={g().shaft} class="shaft" /><path d={g().head} class="head" /></g>; }}</For>
        </svg>
      </Show>
    </div>
  );
}
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
export function Pips(p: { n: number }) {
  return <svg viewBox="0 0 30 30"><For each={PIPS[p.n]}>{(i) => <circle cx={7 + (i % 3) * 8} cy={7 + Math.floor(i / 3) * 8} r="2.7" />}</For></svg>;
}
