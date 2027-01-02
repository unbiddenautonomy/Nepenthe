/**
 * Where the panes stand. Frames and bodies are laid flat and placed by their boxes, and a body is never inside its frame. So a
 * chart that is dragged across the desk is the same chart, with its zoom and its drawings, and is not made again.
 */
import { batch, createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show, untrack, type Accessor, type JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { beside, fit, move, place, resize, sizeOf, stacksOf, stackWith, type Box, type Group, type PaneAt, type Placed, type Seam, type Stack, type Way, type Zone } from '../desk/layout.ts';
import { leastFor } from '../desk/spaces.ts';
import type { Rows } from '../desk/table.ts';
import { PANES, type PaneKind } from '../panes/index.tsx';
import { Icon } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { Name } from '../ui/figures.tsx';
import { Panel } from '../ui/menu.tsx';
import { Face } from './face.tsx';
import { KeyFor } from './keys.tsx';
import { useShell, type PaneUse } from './state.ts';

/** Under a finger, a header has a line for the tabs and a line for what the pane is on. Many tabs take a second line, so the header says how high it is. */
const HEADER = 28, TALL = 80, isMain = (p: PaneAt) => PANES[p.kind]!.main === true, isWide = (p: PaneAt) => PANES[p.kind]!.wide === true;
const styleOf = (b: Box) => ({ left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
interface Drop { stack: string; zone: Zone; index?: number; box: Box; /** Pixels it keeps, when it is slimmer than half of where it lands. */ room?: number }
/** What the keyboard asks of the floor: the pane next door, a pane moved, the next tab. */
export interface Steps { step(way: Way): void; carry(way: Way): void; tab(): void }

export function Floor(p: { steps: (s: Steps) => void }): JSX.Element {
  const at = useShell(), [room, setRoom] = createSignal({ w: innerWidth - 64, h: innerHeight - 60 }), [size, setSize] = createSignal(sizeOf(innerWidth)), [held, setHeld] = createSignal<{ pane: string; x: number; y: number; drop?: Drop | undefined }>(), [settling, setSettling] = createSignal(false);
  const [heads, setHeads] = createSignal<ReadonlyMap<string, number>>(new Map());
  let floor!: HTMLElement;
  onMount(() => { const see = () => { setRoom({ w: floor.clientWidth, h: floor.clientHeight }); setSize(sizeOf(innerWidth)); }, watch = new ResizeObserver(see); watch.observe(floor); see(); onCleanup(() => watch.disconnect()); });

  const free = () => size() === 'laptop', box = (): Box => ({ x: 0, y: 0, ...room() });
  const tall = (s: Stack | undefined) => size() === 'tablet' && !!s && s.panes.length > 1;
  const root = createMemo(() => fit(at.root(), size(), isMain, at.focused(), isWide)), placed = createMemo((): Placed => {
    const alone = at.zoomed(), stack = alone && stacksOf(root()).find((s) => s.panes.some((x) => x.id === alone));
    return stack ? { stacks: [{ stack, box: box() }], seams: [] } : place(root(), box(), leastFor);
  });
  const stacks = createMemo(() => new Map(placed().stacks.map((s) => [s.stack.id, s]))), others = () => at.visited().filter((n) => n !== at.space()).flatMap((n) => stacksOf(at.rootOf(n)));
  /** Frames and bodies in reading order, so that Tab goes through a pane before it goes to the next. Those of other workspaces wait out of sight. */
  const items = createMemo(() => [...stacksOf(root()), ...others()].flatMap((s) => [`s ${s.id}`, ...s.panes.map((x) => `p ${x.id}`)]));

  // Panes glide to their new places after a change, and follow the hand at once during one.
  createEffect(on(at.arranged, () => { if (held() || dragging) return; setSettling(true); const t = setTimeout(() => setSettling(false), 160); onCleanup(() => clearTimeout(t)); }, { defer: true }));
  let dragging = false;

  /** The part of a pane that listens to the arrow keys has the keyboard, or the pane itself. */
  const giveKeys = (pane: string) => { const el = document.getElementById(`body-${pane}`); (el?.querySelector<HTMLElement>('[tabindex="0"]:not(button)') ?? el)?.focus({ preventScroll: true }); };
  const focusBody = (pane: string) => { batch(() => { at.front(pane); at.setFocused(pane); }); queueMicrotask(() => giveKeys(pane)); };
  // The keyboard follows the light, so that a key never goes to a button that was pressed a while ago.
  createEffect(on(at.focused, (pane) => { queueMicrotask(() => { const now = document.activeElement; if (!now?.matches('input,textarea,[role=tab]') && !document.getElementById(`body-${pane}`)?.contains(now)) giveKeys(pane); }); }));
  const stackNow = () => stackWith(root(), at.focused());
  p.steps({
    step: (way) => { const s = stackNow(), to = s && beside(placed(), s.id, way), next = to && stacks().get(to)?.stack; if (next) focusBody(next.panes[next.at]!.id); },
    carry: (way) => {
      const now = at.root(), s = stackNow(), to = s && beside(placed(), s.id, way);
      if (!now || !s || !free()) return;
      const zone = ({ left: 'left', right: 'right', up: 'top', down: 'bottom' } as const)[way];
      // Alone in its stack it joins the one next door, and among tabs it first steps out on that side.
      at.arrange('moved a pane', s.panes.length > 1 ? move(now, at.focused(), s.id, zone) : to ? move(now, at.focused(), to, 'middle') : now);
      focusBody(at.focused());
    },
    tab: () => { const s = stackNow(); if (s && s.panes.length > 1) focusBody(s.panes[(s.at + 1) % s.panes.length]!.id); },
  });

  /** Where a pane would land: on a header between tabs, in the middle as a tab, or along the nearest edge. */
  function dropAt(x: number, y: number, pane: string): Drop | undefined {
    const hit = placed().stacks.find(({ box: b }) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
    if (!hit) return undefined;
    const { stack, box: b } = hit, alone = stack.panes.length === 1 && stack.panes[0]!.id === pane;
    if (alone) return undefined;
    if (y < b.y + HEADER) {
      const tabs = [...floor.querySelectorAll<HTMLElement>(`[data-tab-of="${stack.id}"]`)], from = floor.getBoundingClientRect().left, index = tabs.filter((t) => { const r = t.getBoundingClientRect(); return x + from > r.left + r.width / 2; }).length;
      return { stack: stack.id, zone: 'middle', index, box: { ...b, h: HEADER } };
    }
    const across = (x - b.x) / b.w, down = (y - b.y) / b.h, edges: [Zone, number][] = [['left', across], ['right', 1 - across], ['top', down], ['bottom', 1 - down]], [zone, far] = edges.sort((m, n) => m[1] - n[1])[0]!;
    if (far > 0.26) return { stack: stack.id, zone: 'middle', box: b };
    const was = placed().stacks.find((s) => s.stack.panes.some((q) => q.id === pane))?.box, w = Math.min(b.w / 2, was?.w ?? b.w), h = Math.min(b.h / 2, was?.h ?? b.h), side = zone === 'left' || zone === 'right';
    const land = { left: { ...b, w }, right: { ...b, x: b.x + b.w - w, w }, top: { ...b, h }, bottom: { ...b, y: b.y + b.h - h, h } }, slim = side ? w < b.w / 2 : h < b.h / 2;
    return { stack: stack.id, zone, box: land[zone as keyof typeof land], ...(slim ? { room: side ? w : h } : {}) };
  }
  const lift = (pane: string) => (e: PointerEvent) => {
    if (e.button !== 0 || !free() || at.zoomed() || (e.target as Element).closest('button:not([role=tab]),.choice')) return;
    const el = e.currentTarget as HTMLElement, [x0, y0] = [e.clientX, e.clientY];
    // Held from the first moment, because a quick hand is off the header before the next word of it.
    el.setPointerCapture(e.pointerId);
    const go = (m: PointerEvent) => {
      if (!held() && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return;
      const f = floor.getBoundingClientRect(), x = m.clientX - f.left, y = m.clientY - f.top;
      setHeld({ pane, x, y, drop: dropAt(x, y, pane) });
    };
    const stop = (done: boolean) => {
      el.removeEventListener('pointermove', go); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', cancel); removeEventListener('keydown', escape, true);
      const h = held(), now = at.root();
      setHeld(undefined);
      if (done && h?.drop && now) { at.arrange('moved a pane', move(now, pane, h.drop.stack, h.drop.zone, h.drop.index, h.drop.room)); focusBody(pane); }
    };
    const up = () => stop(true), cancel = () => stop(false), escape = (k: KeyboardEvent) => { if (k.key === 'Escape' && held()) { k.stopPropagation(); k.preventDefault(); stop(false); } };
    el.addEventListener('pointermove', go); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', cancel); addEventListener('keydown', escape, true);
  };

  const pull = (s: Seam, by: number, run: boolean) => { const now = at.root(); if (now) at.arrange('changed the size of a pane', resize(now, box(), leastFor, s.split, s.index, by), run); };
  const seam = (s: Accessor<Seam>): JSX.Element => {
    const across = () => s().way === 'row';
    const take = (e: PointerEvent) => {
      const el = e.currentTarget as HTMLElement, it = s(), start = across() ? e.clientX : e.clientY, from = at.root()!;
      let first = true;
      el.setPointerCapture(e.pointerId);
      dragging = true;
      const go = (m: PointerEvent) => { at.arrange('changed the size of a pane', resize(from, box(), leastFor, it.split, it.index, (across() ? m.clientX : m.clientY) - start), !first); first = false; };
      const stop = () => { dragging = false; el.removeEventListener('pointermove', go); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
      el.addEventListener('pointermove', go); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
    };
    const key = (e: KeyboardEvent) => { const by = { ArrowLeft: -16, ArrowUp: -16, ArrowRight: 16, ArrowDown: 16 }[e.key]; if (by && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') === across()) { e.preventDefault(); e.stopPropagation(); pull(s(), by, true); } };
    return <div class="seam" data-way={s().way} role="separator" tabindex="0" aria-orientation={across() ? 'vertical' : 'horizontal'} aria-label="Drag to change the size, or use the arrow keys" style={styleOf(s().box)} onPointerDown={take} onKeyDown={key} />;
  };

  return (
    <main ref={floor} class="floor" classList={{ settling: settling(), moving: !!held() }} data-size={size()}>
      <For each={items()}>{(item) => {
        const id = item.slice(2);
        const mine = () => placed().stacks.find((x) => x.stack.panes.some((y) => y.id === id));
        return item[0] === 's' ? <Frame id={id} tall={tall(stacks().get(id)?.stack)} at={() => stacks().get(id)} lift={lift} free={free()} focus={focusBody} rose={(h) => setHeads((all) => (all.get(id) === h ? all : new Map(all).set(id, h)))} /> : <Body id={id} head={tall(mine()?.stack) ? heads().get(mine()!.stack.id) ?? TALL : HEADER} placed={() => { const s = mine(); return s?.stack.panes[s.stack.at]?.id === id ? s.box : undefined; }} />;
      }}</For>
      <Show when={free()}><For each={placed().seams.map((s) => `${s.split} ${s.index}`)}>{(key) => { let was!: Seam; return seam(() => (was = placed().seams.find((s) => `${s.split} ${s.index}` === key) ?? was)); }}</For></Show>
      <Show when={held()}>{(h) => <><Show when={h().drop}>{(d) => <div class="landing" style={styleOf(d().box)} />}</Show><div class="lifted" style={{ transform: `translate(${h().x + 10}px,${h().y + 8}px)` }}>{PANES[at.paneOf(h().pane)?.kind ?? 'SOON']!.title}</div></>}</Show>
      <Show when={!at.root()}><div class="bare"><p>This workspace is empty.</p><p>Press <KeyFor of="command" /> and type a name or a function, or bring back what was here.</p><div><button class="tool words" onClick={() => at.open('GP')}>Open a chart</button><button class="tool words" onClick={() => at.open('WL')}>Open the watchlist</button><button class="tool words" onClick={() => at.alter('put a workspace back', { spaces: Object.fromEntries(Object.entries(at.arranged().spaces).filter(([k]) => Number(k) !== at.space())) })}>Put it back as it came</button></div></div></Show>
    </main>
  );
}

/** The header of a stack: a title or its tabs, what its front pane is on, that pane's own tools, its menu and its link. */
function Frame(p: { id: string; tall: boolean; at: Accessor<{ stack: Stack; box: Box } | undefined>; lift: (pane: string) => (e: PointerEvent) => void; free: boolean; focus: (pane: string) => void; rose: (height: number) => void }): JSX.Element {
  const at = useShell(), [menu, setMenu] = createSignal<'pane' | 'link'>();
  let more!: HTMLButtonElement, dot!: HTMLButtonElement, was!: { stack: Stack; box: Box };
  const rises = (head: HTMLElement) => { const see = new ResizeObserver(() => { if (p.tall && head.offsetHeight) p.rose(head.offsetHeight); }); see.observe(head); onCleanup(() => see.disconnect()); };
  const here = () => (was = p.at() ?? was), front = createMemo(() => here()?.stack.panes[here().stack.at]), kind = (): PaneKind => PANES[front()?.kind ?? 'SOON']!, frontId = createMemo(() => front()?.id), use = createMemo(() => { const id = frontId(); return id === undefined ? undefined : paneUse(at, id, () => true); });
  const lit = () => here()?.stack.panes.some((x) => x.id === at.focused());
  const act = (f: () => void) => () => { setMenu(undefined); f(); };
  const tabKey = (e: KeyboardEvent, i: number) => { const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key], all = here().stack.panes; if (!step) return; e.preventDefault(); const next = all[(i + step + all.length) % all.length]!; at.front(next.id); at.setFocused(next.id); queueMicrotask(() => document.getElementById(`tab-${next.id}`)?.focus()); };
  return (
    <Show when={p.at()}>
      <section class="frame" aria-label={kind().title} data-lit={lit() ? '' : undefined} data-tall={p.tall ? '' : undefined} data-kind={front()?.kind} style={styleOf(here().box)} onContextMenu={(e) => { e.preventDefault(); setMenu('pane'); }}
        onPointerDown={(e) => { if (!(e.target as Element).closest('button')) { const f = front(); if (f) p.focus(f.id); } }}>
        <header ref={rises} onPointerDown={(e) => { const f = front(); if (f && !(e.target as Element).closest('[role=tab]')) p.lift(f.id)(e); }} onClick={(e) => { const f = front(); if (f && e.detail && (e.target as Element).closest('.choice')) p.focus(f.id); }} onDblClick={(e) => { if (!(e.target as Element).closest('button')) at.zoom(front()?.id); }}>
          <i class="light" aria-hidden="true" />
          <Show when={here().stack.panes.length > 1} fallback={<h2>{kind().title}</h2>}>
            <div class="tabs" role="tablist"><For each={here().stack.panes}>{(x, i) => <button role="tab" id={`tab-${x.id}`} data-tab-of={p.id} aria-selected={front()?.id === x.id} aria-controls={`body-${x.id}`} tabindex={front()?.id === x.id ? 0 : -1} onPointerDown={(e) => p.lift(x.id)(e)} onClick={() => { at.front(x.id); at.setFocused(x.id); }} onAuxClick={(e) => { if (e.button === 1) at.shut(x.id); }} onKeyDown={(e) => tabKey(e, i())}><TabName pane={x} among={here().stack.panes} /><Show when={PANES[x.kind]!.count}>{(n) => <TabCount of={n()} />}</Show></button>}</For></div>
          </Show>
          <Show when={use()} keyed>{(u) => <><div class="about"><Show when={kind().about}>{(A) => <Dynamic component={A()} at={u} />}</Show></div><Show when={kind().tools}>{(T) => <Dynamic component={T()} at={u} />}</Show></>}</Show>
          <button ref={more} class="tool more" aria-label={`More for ${kind().title}`} aria-haspopup="menu" aria-expanded={menu() === 'pane'} onClick={() => setMenu(menu() ? undefined : 'pane')}><Icon of="more" /></button>
          <button ref={dot} class="link" data-group={front()?.link || undefined} aria-haspopup="menu" aria-expanded={menu() === 'link'} aria-label={front()?.link ? `Link ${front()!.link}. Panes with this dot follow one name` : 'Not linked'} title={front()?.link ? 'Panes with this dot follow one name' : 'Not linked'} onClick={() => setMenu(menu() ? undefined : 'link')} />
        </header>
      </section>
      <Show when={menu() === 'pane' && front()}>{(f) => (
        <Panel from={more} label={kind().title} menu close={() => setMenu(undefined)}>
          <button onClick={act(() => at.flip(f().id))}>{at.flipped().has(f().id) ? 'Back to the picture' : 'Its numbers as a table'}<KeyFor of="flip" /></button>
          <button onClick={act(() => at.zoom(f().id))}>{at.zoomed() ? 'Give the desk back' : 'Give it the whole desk'}<KeyFor of="zoom" /></button>
          <Show when={p.free}><button onClick={act(() => { p.focus(f().id); at.open(f().kind, { apart: true, name: at.nameIn(f()), interval: at.intervalOf(f().id) }); })}>Another beside it</button></Show>
          <button onClick={act(() => at.shut(f().id))}>Close<KeyFor of="close" /></button>
        </Panel>
      )}</Show>
      <Show when={menu() === 'link' && front()}>{(f) => <LinkMenu from={dot} pane={f()} close={() => setMenu(undefined)} />}</Show>
    </Show>
  );
}
/** Two panes of one kind are told apart by what they are on. */
function TabName(p: { pane: PaneAt; among: readonly PaneAt[] }): JSX.Element {
  const at = useShell(), same = () => p.among.filter((x) => x.kind === p.pane.kind), title = PANES[p.pane.kind]!, name = () => at.nameIn(p.pane), oneName = () => same().every((x) => at.nameIn(x) === name());
  return <Show when={same().length > 1} fallback={title.short ?? title.title}><Show when={!oneName()}><Name of={name()} /> </Show>{p.pane.kind === 'GP' ? at.intervalOf(p.pane.id) : oneName() ? title.short ?? title.title : ''}</Show>;
}
const TabCount = (p: { of: (at: ReturnType<typeof useShell>) => number }): JSX.Element => { const at = useShell(), n = () => p.of(at); return <Show when={n()}><i>{n()}</i></Show>; };

/** Which group a pane follows, and what the group passes on. A name always travels, and the rest are the visitor's to switch on. */
function LinkMenu(p: { from: Element; pane: PaneAt; close: () => void }): JSX.Element {
  const at = useShell(), carries = () => at.arranged().carries[p.pane.link as Exclude<Group, 0>];
  const pass = (key: 'interval' | 'crosshair' | 'range', words: string) => <button role="menuitemcheckbox" aria-checked={carries()[key]} onClick={() => at.carry(p.pane.link as Exclude<Group, 0>, { [key]: !carries()[key] })}>{words}</button>;
  return (
    <Panel from={p.from} label="Link" class="links" menu close={p.close}>
      <div class="dots" role="group" aria-label="Which panes it follows"><For each={[1, 2, 3, 4, 0] as Group[]}>{(g) => <button class="link" role="menuitemradio" data-group={g || undefined} aria-checked={p.pane.link === g} aria-label={g ? `Group ${g}, on ${named(at.nameIn({ ...p.pane, link: g }))}` : 'No group'} onClick={() => at.link(p.pane.id, g)} />}</For></div>
      <Show when={p.pane.link} fallback={<p>This pane keeps its own name, whatever the others do.</p>}><p>Panes with this dot share</p><button role="menuitemcheckbox" aria-checked="true" disabled>The name, always</button>{pass('interval', 'The interval')}{pass('crosshair', 'The crosshair')}{pass('range', 'The dates in view')}</Show>
    </Panel>
  );
}

const faces = new Map<string, [Accessor<Accessor<Rows> | undefined>, (rows: Accessor<Rows>) => void]>();
/** It belongs to whoever makes it, so it is made once for as long as that pane is there, whatever moves around it. */
function paneUse(at: ReturnType<typeof useShell>, id: string, shown: Accessor<boolean>): PaneUse {
  const kind = untrack(() => at.paneOf(id))?.kind ?? 'SOON';
  return { id, kind, shown, name: createMemo(() => at.nameIn(at.paneOf(id))), interval: createMemo(() => at.intervalOf(id)), choice: createMemo(() => at.holds(id).choice), sort: createMemo(() => at.holds(id).sort), pick: (name) => at.pick(name, id), setInterval: (i) => at.setIntervalOf(id, i), choose: (choice) => at.hold(id, { choice }), order: (sort) => at.hold(id, { sort: sort ?? '' }), tell: (rows) => faces.get(id)?.[1](rows) };
}

/** What is inside a pane. It stays when it is behind another tab, and is made the first time it is seen. */
function Body(p: { id: string; head: number; placed: Accessor<Box | undefined> }): JSX.Element {
  const at = useShell(), [rows, setRows] = createSignal<Accessor<Rows>>(), [met, setMet] = createSignal(false), turned = () => at.flipped().has(p.id);
  faces.set(p.id, [rows, (f) => setRows(() => f)]);
  onCleanup(() => faces.delete(p.id));
  createEffect(() => { if (p.placed()) setMet(true); });
  const shown = createMemo(() => !!p.placed()), use = paneUse(at, p.id, () => shown() && !turned()), kind = PANES[use.kind]!;
  const box = () => { const b = p.placed(); return b && styleOf({ x: b.x, y: b.y + p.head, w: b.w, h: Math.max(0, b.h - p.head) }); };
  const own = (e: KeyboardEvent) => { if (!turned() && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) kind.keys?.(use, at, e); };
  return (
    <div id={`body-${p.id}`} class={`body ${kind.class ?? ''}`} role="tabpanel" aria-label={kind.title} tabindex="-1" data-kind={use.kind} style={box() ?? { display: 'none' }} onFocusIn={() => at.setFocused(p.id)} onPointerDown={() => at.setFocused(p.id)} onKeyDown={own}>
      <Show when={met()}>
        <div class="picture" style={turned() ? { display: 'none' } : undefined}><Dynamic component={kind.body} at={use} /></div>
        <Show when={turned()}><Face rows={rows()} close={() => at.flip(p.id)} /></Show>
      </Show>
    </div>
  );
}
