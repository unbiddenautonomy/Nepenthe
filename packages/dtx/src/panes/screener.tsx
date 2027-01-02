/** The screener: questions asked of all fifty companies at once. Sixteen come with the desk, and a visitor can change any of them or put together their own. */
import { batch, createEffect, createMemo, createSignal, For, Show, untrack, type Accessor, type JSX } from 'solid-js';
import { alike, type Alert } from '../desk/alerts.ts';
import { listName } from '../desk/lists.ts';
import { called, FIRST, everyOf, foundBy, freeName, headOf, isStudy, keepScan, kindOf, MOST, said, scanAt, scanOn, SCANS, written, type Condition, type Found, type Reading, type Scan, type ScanAt } from '../desk/screen.ts';
import type { Rows } from '../desk/table.ts';
import { useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { Change, Name, Price } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { Ask, WORDS } from './asks.tsx';

const sharesOf = (at: Shell): string[] => at.about.instruments.filter((i) => i.kind === 'share').map((i) => i.id), NOBODY: Found = { ids: [], unread: 0 };
/** Real milliseconds for which a row keeps its place, so that it holds still under a finger. A name that joins or leaves is seen at once. */
const SETTLES = 5000;

/** A scan at work: the names that fit it, in an order that holds still, and how many names still wait for their past. */
export function createScan(scan: Accessor<Scan | undefined>, shown: Accessor<boolean>) {
  const at = useShell(), { readings } = at, shares = sharesOf(at), wants = createMemo(() => { const s = scan(); return shown() && s ? { conditions: s.all, ids: shares } : undefined; });
  readings.follow(wants);
  const found = createMemo((was: Found) => { readings.beat(); const s = scan(); return !shown() ? was : s ? untrack(() => foundBy(s, shares, readings.valueOf)) : NOBODY; }, NOBODY);
  let turned = -Infinity;
  const ids = createMemo((was: string[]) => { const { ids } = found(), same = ids.length === was.length && ids.every((id) => was.includes(id)), now = performance.now(); if (same && now - turned < SETTLES) return was; turned = now; return ids; }, [], { equals: (a, b) => a.join() === b.join() });
  return { ids, unread: () => found().unread, coming: () => { const w = wants(); return w ? readings.coming(w) : 0; } };
}
/** How many names fit each scan that comes at no cost. One that needs bars inside the day is counted only once somebody has opened it. */
function createCounts(shown: Accessor<boolean>, open: Accessor<Scan | undefined>): Accessor<ReadonlyMap<Scan, number>> {
  const at = useShell(), { readings } = at, shares = sharesOf(at), [looked, setLooked] = createSignal<ReadonlySet<string>>(new Set()), light = (s: Scan) => s.all.every((c) => (everyOf(c) ?? '1d') === '1d' && (!isStudy(c.right) || c.right.every === '1d')), key = (s: Scan) => JSON.stringify(s.all);
  createEffect(() => { const s = open(); if (s && shown()) setLooked((all) => (all.has(key(s)) ? all : new Set([...all, key(s)]))); });
  const all = createMemo(() => [...SCANS, ...at.arranged().scans].filter((s) => s.all.length && (light(s) || looked().has(key(s)))));
  readings.follow(() => (shown() ? { conditions: all().flatMap((s) => s.all), ids: shares } : undefined));
  return createMemo((was: ReadonlyMap<Scan, number>) => { readings.beat(); return shown() ? untrack(() => new Map(all().flatMap((s): [Scan, number][] => { const f = foundBy(s, shares, readings.valueOf); return f.unread < shares.length ? [[s, f.ids.length]] : []; }))) : was; }, new Map());
}

/** The numbers worth a column: what the scan asks about, besides the price and the day's change, which every row has. */
function columnsOf(scan: Scan | undefined): Reading[] {
  const seen = new Set<string>();
  return (scan?.all ?? []).flatMap((c) => [c.left, ...(typeof c.right === 'number' ? [] : [c.right])]).filter((r) => { const k = JSON.stringify(r); if (seen.has(k) || (!isStudy(r) && (r.fact === 'price' || r.fact === 'change'))) return false; seen.add(k); return true; });
}
const COLUMNS = 3;
export function Figure(p: { of: string; is: Reading }): JSX.Element { const { readings } = useShell(), now = createMemo(() => { readings.beat(); return untrack(() => readings.valueOf(p.of)(p.is, 0, isStudy(p.is) ? p.is.every : undefined)); }); return <span class="num">{now() === undefined ? '…' : written(kindOf(p.is), now()!, WORDS)}</span>; }

/** Changing the visitor's scans, which the pane, the phone and the alerts share. An alert on a scan goes with it. */
export function createScans(at: Shell, choose: (kept: string) => void) {
  const mine = () => at.arranged().scans, onIt = (name: string) => (a: Alert) => a.on.of === 'scan' && a.on.scan === keepScan({ of: 'mine', name });
  return {
    mine,
    make: (from?: Scan): string | undefined => {
      if (mine().length >= MOST.scans) { at.say(`${MOST.scans} scans of your own is as many as the desk keeps`); return undefined; }
      const name = freeName(from?.name ?? 'My scan', mine());
      at.rescan('made a scan', [...mine(), { name, all: from ? [...from.all] : [FIRST] }]);
      choose(keepScan({ of: 'mine', name }));
      return name;
    },
    change: (name: string, all: readonly Condition[], run = false) => at.rescan('changed a scan', mine().map((s) => (s.name === name ? { ...s, all } : s)), run),
    rename: (name: string, typed: string): void => {
      const to = listName(typed);
      if (!to || to === name) return;
      if ([...SCANS, ...mine()].some((s) => s.name === to)) { at.say(`There is a scan called ${to} already`); return; }
      // All at once, so that no pane sees its scan gone for a moment.
      batch(() => {
        at.alter('renamed a scan', { scans: mine().map((s) => (s.name === name ? { ...s, name: to } : s)), alerts: at.arranged().alerts.map((a) => (onIt(name)(a) ? { ...a, on: { of: 'scan' as const, scan: keepScan({ of: 'mine', name: to }) } } : a)) });
        at.follow(`!${keepScan({ of: 'mine', name })}`, `!${keepScan({ of: 'mine', name: to })}`); choose(keepScan({ of: 'mine', name: to }));
      });
    },
    forget: (name: string): void => { at.alter(`forgot the scan ${name}`, { scans: mine().filter((s) => s.name !== name), alerts: at.arranged().alerts.filter((a) => !onIt(name)(a)) }); choose(keepScan({ of: 'ready', name: SCANS[0]!.name })); at.say(`Forgot ${name}. Undo brings it back`); },
  };
}
/** A bell that rings when another name joins. */
export function ScanBell(p: { scan: ScanAt }): JSX.Element {
  const at = useShell(), wait = () => ({ of: 'scan' as const, scan: keepScan(p.scan) }), set = () => at.arranged().alerts.find((a) => !a.rests && alike(a.on, wait()));
  return <button type="button" class="tool words bell" aria-pressed={!!set()} title={set() ? 'Stop telling me when a name joins' : 'Tell me when a name joins'} onClick={() => { const a = set(); if (a) at.realert('took an alert away', a.key, undefined); else if (at.alertOn(wait())) at.say(`Alert set on ${p.scan.name}`); }}><Icon of="bell" /><span>{set() ? 'Telling you' : 'Tell me'}</span></button>;
}

/** What a scan asks, and the way to change it. One of the desk's own is copied first, so that it is always there as it was. */
export function ScanRules(p: { at: ScanAt; scan: Scan; scans: ReturnType<typeof createScans>; open: boolean; setOpen: (open: boolean) => void }): JSX.Element {
  const own = () => p.at.of === 'mine', put = (all: readonly Condition[], run?: boolean) => p.scans.change(p.scan.name, all, run), ready = () => SCANS.find((s) => !own() && s.name === p.scan.name);
  return (
    <div class="rules" data-open={p.open && own() ? '' : undefined}>
      <Show when={ready()}>{(r) => <p>{r().about}.</p>}</Show>
      <Show when={own() && p.open} fallback={
        <ul class="terms">
          <For each={p.scan.all} fallback={<li class="quiet">It asks nothing yet.</li>}>{(c) => <li>{said(c, WORDS)}</li>}</For>
          <li class="alter"><button type="button" class="tool words" onClick={() => { if (!own() && !p.scans.make(p.scan)) return; p.setOpen(true); }}>{own() ? 'Change' : 'Change a copy'}</button></li>
        </ul>}>
        <div class="renames"><input aria-label="What this scan is called" maxlength="40" value={p.scan.name} onChange={(e) => { p.scans.rename(p.scan.name, e.currentTarget.value); e.currentTarget.value = p.scan.name; }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /><button type="button" class="tool words" onClick={() => p.scans.forget(p.scan.name)}>Forget it</button><button type="button" class="tool words ready" onClick={() => p.setOpen(false)}>Done</button></div>
        <p>Every one of these has to hold.</p>
        <For each={p.scan.all.map((_, i) => i)}>{(i) => <Show when={p.scan.all[i]}>{(c) => <Ask of={c()} put={(to, run) => put(p.scan.all.map((x, k) => (k === i ? to : x)), run)} drop={p.scan.all.length > 1 ? () => put(p.scan.all.filter((_, k) => k !== i)) : undefined} />}</Show>}</For>
        <button type="button" class="tool words adds" disabled={p.scan.all.length >= MOST.conditions} onClick={() => put([...p.scan.all, { left: { fact: 'busy' }, is: 'above', right: 1.5 }])}>Add a condition</button>
      </Show>
    </div>
  );
}

/** What is said where no name is. */
export function nobody(scan: Scan | undefined, unread: number, coming: number): string {
  return !scan?.all.length ? 'Add a condition, and the names that meet it stand here.' : coming ? `Reading the past of ${coming} ${coming === 1 ? 'name' : 'names'}.` : unread ? 'It is too early in the day to say.' : 'No company fits this just now.';
}

export function Screener(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), scans = createScans(at, p.at.choose), on = createMemo(() => { const a = scanAt(p.at.choice()); return scanOn(a, scans.mine()) ? a : scanAt(undefined); }, undefined, { equals: (a, b) => a.of === b.of && a.name === b.name }), scan = createMemo(() => scanOn(on(), scans.mine())), [open, setOpen] = createSignal(false);
  const { ids, unread, coming } = createScan(scan, p.at.shown), counts = createCounts(p.at.shown, scan), columns = createMemo(() => columnsOf(scan()).slice(0, COLUMNS), [], { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  // The builder closes when the scan it was changing is no longer the one in view.
  createEffect(() => { const { of } = on(); if (of === 'ready') setOpen(false); });
  p.at.tell((): Rows => ({ title: on().name, heads: [{ name: 'Name', as: 'name' }, { name: 'Last', as: 'price' }, { name: 'Change %', as: 'percent' }, ...columns().map((r) => ({ name: called(r), as: 'number' as const }))], rows: ids().map((id) => { const q = at.quoteOf(id)(), { previousClose } = at.instrument(id), last = q?.last ?? previousClose; return [id, last, (last / previousClose - 1) * 100, ...columns().map((r) => at.readings.valueOf(id)(r, 0, isStudy(r) ? r.every : undefined) ?? '')]; }) }));
  const row = (s: Scan, of: ScanAt['of']) => { const is = () => on().of === of && on().name === s.name; return <button role="radio" aria-checked={is()} data-scan={s.name} onClick={() => { p.at.choose(keepScan({ of, name: s.name })); setOpen(false); }}><span>{s.name}</span><small class="num">{counts().get(s) ?? '·'}</small></button>; };
  return (
    <div class="by-width"><div class="screener">
      <div class="scans scroll" role="radiogroup" aria-label="Scans"><For each={SCANS}>{(s) => row(s, 'ready')}</For><Show when={scans.mine().length}><h4>Yours</h4></Show><For each={scans.mine()}>{(s) => row(s, 'mine')}</For><button class="make" onClick={() => { if (scans.make()) setOpen(true); }}><Icon of="plus" />A scan of your own</button></div>
      <div class="fits">
        <Show when={scan()}>{(s) => <>
          <header><h3>{s().name}</h3><small class="num">{coming() ? '' : `${ids().length} of ${sharesOf(at).length}`}</small><ScanBell scan={on()} /></header>
          <ScanRules at={on()} scan={s()} scans={scans} open={open()} setOpen={setOpen} />
          <Show when={ids().length} fallback={<p class="empty">{nobody(s(), unread(), coming())}</p>}>
            <div class="matches scroll" role="table" aria-label={`Names that fit ${s().name}`} style={{ '--columns': columns().length }}>
              <p role="row" class="heads"><span role="columnheader">Name</span><span role="columnheader">Last</span><span role="columnheader">Today</span><For each={columns()}>{(r) => <span role="columnheader" title={called(r)}>{headOf(r)}</span>}</For></p>
              <For each={ids()}>{(id) => <Match id={id} on={p.at.name() === id} columns={columns()} pick={p.at.pick} />}</For>
            </div>
          </Show>
        </>}</Show>
      </div>
    </div></div>
  );
}
function Match(p: { id: string; on: boolean; columns: readonly Reading[]; pick: (name: string) => void }): JSX.Element {
  const at = useShell(), quote = at.quoteOf(p.id), { previousClose } = at.instrument(p.id), last = () => quote()?.last ?? previousClose;
  return <button role="row" class="match" data-match={p.id} aria-pressed={p.on} onClick={() => p.pick(p.id)}><span role="cell"><Name of={p.id} /></span><span role="cell"><Price of={last() / 100} /></span><span role="cell"><Change of={(last() / previousClose - 1) * 100} after="%" /></span><For each={p.columns}>{(r) => <span role="cell"><Figure of={p.id} is={r} /></span>}</For></button>;
}
