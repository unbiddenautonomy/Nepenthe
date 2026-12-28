import { batch, createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { AHEAD, LEVELS, LinkError, PRACTICE, fromLink, type GameId, type Saved, type Side } from '@nepenthe/board-core';
import { DEFAULT_THEME, picture, sheet, theme as findTheme, THEMES, wearing } from '../../themes/index.ts';
import { keep, kept, keptGame } from '../remember.ts';
import { createSession, type Arrow, type Happening, type Session } from '../session.ts';
import { play as sound } from '../sound.ts';
import { STORED } from '../stored.ts';
import { joinHost } from '../host.ts';
import type { Room } from '../three/room.ts';
import { Board, type Drag, type Picker } from './Board.tsx';
import { Face } from './Face.tsx';
import { Choice, expected, Moves, SearchView, Status } from './Panel.tsx';
import { PracticeView } from './Practice.tsx';

const GAMES: { id: GameId; name: string }[] = [{ id: 'chess', name: 'Chess' }, { id: 'checkers', name: 'Checkers' }, { id: 'backgammon', name: 'Backgammon' }];
/** Five numbers in one row leave no room for zeros. */
const short = (n: number) => (n < 1e4 ? `${n}` : n < 1e6 ? `${n / 1e3}K` : `${n / 1e6}M`);
const media = (q: string) => { const m = matchMedia(q), [on, set] = createSignal(m.matches), hear = () => set(m.matches); m.addEventListener('change', hear); onCleanup(() => m.removeEventListener('change', hear)); return on; };

export function App() {
  const url = new URL(location.href), ask = url.searchParams;
  // In the lift window the board plays a stored game to itself, with no bot, no panel and no sound.
  const lift = ask.has('lift');
  let shared: Saved | null = null, badLink = '';
  if (url.hash.length > 6) try { shared = fromLink(url.hash.slice(1)); } catch (e) { badLink = e instanceof LinkError ? e.message : 'This link could not be read.'; }
  const asked = GAMES.find((g) => g.id === ask.get('game'))?.id;
  if (lift) shared = fromLink(STORED[asked ?? 'chess']);
  const [table, setTable] = createSignal<GameId>(shared?.game ?? asked ?? kept.table ?? 'chess');
  const [themeId, setThemeId] = createSignal(findTheme(ask.get('theme'))?.id ?? findTheme(kept.theme)?.id ?? DEFAULT_THEME);
  const [stone, setStone] = createSignal(ask.get('stone') ?? kept.stone ?? '');
  const theme = createMemo(() => wearing(findTheme(themeId())!, stone()));
  const [loud, setLoud] = createSignal(kept.sound ?? true);
  const [hush, setHush] = createSignal(false);
  const [view, setView] = createSignal<'3d' | 'flat'>(ask.get('view') === 'flat' ? 'flat' : ask.get('view') === '3d' ? '3d' : kept.view ?? '3d');
  const [seen, setSeen] = createSignal(!document.hidden), [paused, setPaused] = createSignal(false);
  const [drag, setDrag] = createSignal<Drag | null>(null), [cursor, setCursor] = createSignal<number | null>(null);
  const [showLine, setShowLine] = createSignal(false), [threeLine, setThreeLine] = createSignal<Arrow[]>([]);
  const [copy, setCopy] = createSignal(''), [others, setOthers] = createSignal(false), [message, setMessage] = createSignal(badLink), [menu, setMenu] = createSignal(false);
  const still = media('(prefers-reduced-motion: reduce)'), narrow = media('(max-width: 859px)'), tall = media('(max-aspect-ratio: 1/1)');
  const tell = joinHost((c) => {
    if (c.type === 'pause') setPaused(true);
    if (c.type === 'resume') setPaused(false);
    if (c.type === 'hello') setHush(c.muted);
    if (c.type === 'control') {
      const v = String(c.value ?? '');
      if (c.name === 'game' && GAMES.some((g) => g.id === v)) setTable(v as GameId);
      if (c.name === 'theme' && findTheme(v)) setThemeId(v);
      if (c.name === 'level' && /^\d$/.test(v)) here().setLevel(+v);
      const d = c.name === 'dice' && v.match(/^([1-6])\D?([1-6])$/);
      if (d) here().realDice(+d[1]!, +d[2]!);
    }
  });
  const happen = (h: Happening, value?: number | string) => {
    if (loud() && !hush() && !lift) sound(theme(), h);
    if (h === 'move' || h === 'capture' || h === 'check' || h === 'dice' || h === 'win') tell(h, value);
  };
  const sessions = Object.fromEntries(GAMES.map(({ id }) => [id, createSession(id, { active: () => table() === id, visible: () => seen() && !paused(), still, quiet: lift, saved: shared?.game === id || lift ? null : keptGame(id), happen })])) as Record<GameId, Session>;
  const here = () => sessions[table()];
  if (shared) { sessions[shared.game].load(shared, true); if (shared.moves.length) sessions[shared.game].play(); }

  if (lift) {
    // The end stays on the table for a few seconds, and then the game begins again.
    const s = sessions[shared!.game];
    createEffect(() => { if (!s.live() || s.auto()) return; const t = setTimeout(() => s.play(), 4500); onCleanup(() => clearTimeout(t)); });
  }

  if (!lift) createEffect(on(themeId, (id) => keep({ theme: id }), { defer: true }));
  if (!lift) createEffect(on(stone, (id) => keep({ stone: id }), { defer: true }));
  createEffect(on(table, (id) => { if (!lift) keep({ table: id }); setThreeLine([]); setDrag(null); }));
  if (!lift) for (const { id } of GAMES) createEffect(on(() => [sessions[id].moves(), sessions[id].level(), sessions[id].you()], () => keep({ games: { ...kept.games, [id]: sessions[id].link() } }), { defer: true }));
  createEffect(() => {
    const { page } = theme(), root = document.documentElement;
    for (const k of ['ground', 'ground2', 'ink', 'soft', 'hair', 'mark', 'alarm', 'good', 'key'] as const) root.style.setProperty(`--${k}`, page[k]);
    const f = theme().flat;
    for (const [k, v] of Object.entries({ 'on-key': page.onKey, flare: page.flare, weight: page.weight, frame: f.frame, line: f.line, 'point-a': f.pointA, 'point-b': f.pointB, die: f.dice, pip: f.pips,
      l0: f.light[0], l1: f.light[1], l2: f.light[2], d0: f.dark[0], d1: f.dark[1], d2: f.dark[2] })) root.style.setProperty(`--${k}`, String(v));
    root.style.colorScheme = page.dark ? 'dark' : 'light';
    root.dataset.theme = theme().id;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', page.ground);
  });
  // The pictures of the pieces. The last ones stay up until the next are ready to show.
  const [drawn, setDrawn] = createSignal(false);
  createEffect(() => {
    const t = theme(), urls = [t.flat.lightSheet, t.flat.darkSheet].map((n) => sheet(t.id, n, narrow())!);
    let old = false; onCleanup(() => { old = true; });
    void Promise.all(urls.map((u) => { const i = new Image(); i.src = u; return i.decode(); })).then(() => { if (old) return; urls.forEach((u, i) => document.documentElement.style.setProperty(`--faces-${i}`, `url("${u}")`)); setDrawn(true); }, () => {});
  });
  onMount(() => {
    const watch = () => setSeen(!document.hidden);
    document.addEventListener('visibilitychange', watch);
    onCleanup(() => document.removeEventListener('visibilitychange', watch));
    (window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200)))(() => setOthers(true));
  });
  const lines = createMemo((): Arrow[] => (table() === 'backgammon' ? threeLine() : showLine() && !here().hint() ? expected(here())?.arrows ?? [] : []));

  // The 3D board loads after the flat one can be played, and takes over only if this device can draw it well.
  const [room, setRoom] = createSignal<Room | null>(null), [solid, setSolid] = createSignal(false), [loading, setLoading] = createSignal(false);
  let canvas!: HTMLCanvasElement, place!: HTMLDivElement, stage!: HTMLElement;
  const wants3d = () => view() === '3d';
  createEffect(on([wants3d, others], () => {
    if (!wants3d() || !others()) { setSolid(false); return; }
    if (room()) { setSolid(true); return; }
    if (loading()) return;
    setLoading(true);
    import('../three/room.ts').then(async ({ openRoom }) => {
      const r = await openRoom({ canvas, theme: theme(), small: narrow(), still, force: ask.has('view') });
      if (r) { batch(() => { setRoom(r); setSolid(wants3d()); }); } else setView('flat');
    }).catch(() => setView('flat')).finally(() => setLoading(false));
  }));
  createEffect(() => { const r = room(); if (r) void r.wear(theme()); });
  createEffect(() => { const r = room(); if (!r || !solid()) return; r.visit(table()); });
  createEffect(() => {
    const r = room();
    if (!r) return;
    for (const { id } of GAMES) { const s = sessions[id]; createEffect(() => r.lay(id, { tokens: s.now().tokens, glide: s.now().glide, turned: s.turned(), dice: s.dice(), drag: table() === id ? drag() : null, picked: s.picked(), targets: s.targets(), last: s.now().last, alarm: s.now().alarm, ready: s.mustTake() ? s.ready() : [], cursor: table() === id ? cursor() : null, arrows: table() === id ? [...lines(), ...(s.hint()?.arrows ?? [])] : [], still: still() })); }
  });
  onMount(() => {
    const fit = () => { const r = room(); if (r) r.fit(canvas.getBoundingClientRect(), place.getBoundingClientRect(), tall()); };
    const w = new ResizeObserver(fit);
    w.observe(place); w.observe(stage);
    createEffect(() => { room(); tall(); table(); queueMicrotask(fit); });
    onCleanup(() => { w.disconnect(); room()?.close(); });
  });
  const picker = (): Picker | null => { const r = room(); return r && solid() ? (x, y) => r.pick(x, y) : null; };

  const share = async () => {
    const link = `${location.origin}${location.pathname}?game=${table()}&theme=${themeId()}${theme().stone ? `&stone=${theme().stone}` : ''}#${here().link()}`, n = here().moves().length;
    try { await navigator.clipboard.writeText(link); setMessage(`Link copied. It holds the whole game, ${n} ${n === 1 ? 'move' : 'moves'}.`); }
    catch { setCopy(link); }
  };
  createEffect(() => { if (!message()) return; const t = setTimeout(() => setMessage(''), 6000); onCleanup(() => clearTimeout(t)); });
  // The checks in `checks/` steer the page through this.
  if (ask.has('check')) Object.assign(window, { check: { here, room, view, setThemeId, setStone, setTable } });
  const s = here;
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'r' && s().needsRoll() && s().yours()) s().roll(); else if (k === 'u') s().takeBack(); else if (k === 'h') void s().askHint(); else if (k === 'f') s().turnBoard(); else return;
    e.preventDefault();
  };
  addEventListener('keydown', onKey); onCleanup(() => removeEventListener('keydown', onKey));

  return (
    <main ref={stage} classList={{ solid: solid(), lift, drawn: drawn() }} style={{ '--slab-a': `url("${picture(themeId(), theme().flat.squareLight, true) ?? ''}")` }}>
      <canvas ref={canvas} aria-hidden="true" classList={{ on: solid() }} />
      <header>
        <h1 class="sr">Chess, checkers and backgammon</h1>
        <nav aria-label="Tables"><For each={GAMES}>{(g) => <button type="button" aria-current={table() === g.id ? 'page' : undefined} onClick={() => setTable(g.id)}>{g.name}</button>}</For></nav>
        <Choice name="theme" class="themes" label="Material" value={themeId()} pick={setThemeId} options={THEMES.map((t) => ({ value: t.id, about: t.about, label: <><i class="chip" style={{ '--a': t.flat.light[1], '--b': t.flat.dark[0], '--c': t.flat.light[0], '--e': t.flat.dark[1] }} /><em>{t.name}</em></> }))} />
        <Show when={theme().stones}>{(all) => (
          <div class="stones">
            <span aria-hidden="true">{all().find((x) => x.id === theme().stone)?.name}</span>
            <Choice name="stone" label="Stone" value={theme().stone!} pick={setStone} options={all().map((x) => ({ value: x.id, about: x.name, label: <><i class="chip" style={{ '--a': x.flat[0], '--b': x.flat[0], '--c': x.flat[0], '--e': x.flat[1] }} /><em class="sr">{x.name}</em></> }))} />
          </div>
        )}</Show>
      </header>
      <div class="table" ref={place}>
        <div class="track" style={{ transform: `translateX(${-100 * GAMES.findIndex((g) => g.id === table())}%)` }}>
          <For each={GAMES}>{(g) => (
            <div class="slot" inert={table() !== g.id}>
              <Show when={(others() && !lift) || table() === g.id}>
                <Board s={sessions[g.id]} theme={theme()} small={narrow()} tall={tall()} solid={solid()} picker={picker} drag={table() === g.id ? drag() : null} setDrag={setDrag} cursor={cursor()} setCursor={setCursor} showLine={table() === g.id ? lines() : []} />
              </Show>
            </div>
          )}</For>
        </div>
        <Show when={s().choosing()}>{(list) => (
          <div class="choose" role="dialog" aria-label="Choose a piece"><p>Make it a</p>
            <For each={list()}>{(m, i) => { const kind = s().lookAt(s().base().ply, (t) => ('promotion' in t ? t.promotion(m) : null)); return <button type="button" ref={(b) => { if (!i()) queueMicrotask(() => b.focus()); }} onClick={() => s().commit(m)}><Face kind={kind!} side={s().base().side} />{kind}</button>; }}</For>
          </div>
        )}</Show>
      </div>
      <div class="hands">
        <Status s={s()} />
        <div class="acts">
          <Show when={s().needsRoll() && s().yours()}><button type="button" class="strong" onClick={() => s().roll()}>Roll</button></Show>
          <button type="button" disabled={!s().canTakeBack()} onClick={() => s().takeBack()}>Undo</button>
          <button type="button" disabled={!s().yours() || s().needsRoll()} onClick={() => (s().hint() ? s().clearHint() : void s().askHint())}>{s().hint() ? 'Hide hint' : 'Hint'}</button>
          <button type="button" onClick={share}>Share</button>
          <button type="button" aria-expanded={menu()} aria-controls="more" onClick={() => setMenu(!menu())}>More</button>
        </div>
        <Show when={message()}><p class="toast" role="status">{message()}</p></Show>
        <Show when={copy()}><label class="toast">Copy this link to the game<input readonly value={copy()} ref={(i) => queueMicrotask(() => i.select())} onBlur={() => setCopy('')} /></label></Show>
        <div id="more" class="more" hidden={!menu()}>
          <Choice name="opponent" label="Across the table" value={s().you() === 'both' ? 'friend' : 'bot'} pick={(v) => s().setYou(v === 'friend' ? 'both' : s().turned() ? 1 : 0)} options={[{ value: 'bot', label: 'The bot' }, { value: 'friend', label: 'A friend beside you' }]} />
          <Choice name="view" label="Board" value={view()} pick={(v) => { setView(v); keep({ view: v }); }} options={[{ value: '3d', label: '3D' }, { value: 'flat', label: 'Flat' }]} />
          <Choice name="sound" label="Sound" value={loud() ? 'on' : 'off'} pick={(v) => { setLoud(v === 'on'); keep({ sound: v === 'on' }); if (v === 'on') sound(theme(), 'move'); }} options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} />
          <div class="row">
            <button type="button" onClick={() => s().turnBoard()}>Turn the board</button>
            <Show when={s().you() !== 'both'}><button type="button" onClick={() => s().setYou((1 - (s().you() as Side)) as Side)}>Swap sides</button></Show>
            <button type="button" onClick={() => { s().fresh(); setMenu(false); }}>New game</button>
          </div>
        </div>
      </div>
      <aside>
        <Show when={s().you() !== 'both'}>
          <Choice name={`level-${s().id}`} class="levels" label={s().id === 'backgammon' ? 'Games it has practised' : 'How far it looks'} value={s().level()} pick={(v) => s().setLevel(v)}
            options={s().id === 'backgammon' ? PRACTICE.map((n, i) => ({ value: i, label: short(n), about: `${n.toLocaleString('en-US')} games${['', ', and looks one roll ahead', ', and looks two rolls ahead'][AHEAD[i]!]}` })) : LEVELS[s().id as 'chess' | 'checkers'].map((l, i) => ({ value: i, label: l.name, about: `Up to ${l.positions.toLocaleString('en-US')} positions` }))} />
        </Show>
        <Show when={s().id === 'backgammon'} fallback={<Show when={s().you() !== 'both'}><SearchView s={s()} showing={showLine()} show={setShowLine} /></Show>}><PracticeView s={s()} show={setThreeLine} /></Show>
        <Moves s={s()} />
      </aside>
      <p class="sr" aria-live="polite">{s().said()}</p>
      <p class="sr" aria-live="assertive">{s().notice()}</p>
    </main>
  );
}
