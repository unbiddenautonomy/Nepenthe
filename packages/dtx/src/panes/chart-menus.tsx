/** What a chart can be asked for: how it draws its bars, the names beside it, the lens it looks through and the studies under that lens. The laptop hangs these from buttons and the phone puts them on sheets. */
import { createMemo, createSignal, For, Index, onMount, Show, type JSX } from 'solid-js';
import { hits } from '../desk/command.ts';
import { LATER_LENSES, LENSES, lensName, TYPES, type StudyAt } from '../desk/charts.ts';
import { FAMILIES, Running, type Study } from '../study/study.ts';
import { STUDIES, studyOf } from '../study/studies.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { Name, rupees } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { Typed } from '../ui/typed.tsx';
import { chartAt, titleOf } from './chart-use.ts';

interface Asked { at: PaneUse; done: () => void }

export function TypeMenu(p: Asked): JSX.Element {
  const at = useShell(), now = () => at.holds(p.at.id).type ?? 'Candles';
  return <div class="listmenu"><For each={TYPES}>{(t) => <button class="pick" role="menuitemradio" aria-checked={now() === t} onClick={() => { at.hold(p.at.id, { type: t }); p.done(); }}>{t}</button>}</For></div>;
}

/** Every question a chart can be asked, the visitor's own among them. */
export function LensMenu(p: Asked): JSX.Element {
  const at = useShell(), { id } = p.at, [typed, setTyped] = createSignal(''), now = () => at.lensOf(id), turn = (lens: string) => { at.hold(id, { lens }); p.done(); }, changed = () => at.arranged().studies[`${id}/${now()}`] !== undefined;
  const keep = (e: Event) => { e.preventDefault(); const name = lensName(typed()); if (!name) return; if (LENSES.some((l) => l.name === name) || LATER_LENSES.some((l) => l.name === name)) { at.say(`${name} is a lens of the desk’s own. Pick another name`); return; } at.keepLens(id, name); at.say(`Kept the lens ${name}`); p.done(); };
  const words = (studies: readonly StudyAt[]) => studies.flatMap((s) => { const study = studyOf(s.of); return study ? [titleOf(new Running(study, s.with))] : []; }).join(', ');
  return (
    <div class="listmenu lensmenu">
      <For each={LENSES}>{(l) => <button class="pick" role="menuitemradio" aria-checked={now() === l.name} onClick={() => turn(l.name)}><span><b>{l.name}</b><small>{l.asks}</small></span></button>}</For>
      <For each={at.arranged().lenses}>{(l) => <div class="own"><button class="pick" role="menuitemradio" aria-checked={now() === l.name} onClick={() => turn(l.name)}><span><b>{l.name}</b><small>{words(l.studies) || 'No studies'}</small></span></button><button class="tool" aria-label={`Forget the lens ${l.name}`} title="Forget this lens" onClick={() => { at.dropLens(l.name); at.say(`Forgot ${l.name}. Undo brings it back`); }}><Icon of="close" /></button></div>}</For>
      <For each={LATER_LENSES}>{(l) => <button class="pick" role="menuitemradio" aria-checked="false" disabled><span><b>{l.name}</b><small>{l.waits}</small></span></button>}</For>
      <hr />
      <form onSubmit={keep}><input aria-label="A name for a lens of your own" placeholder="Keep these studies as a lens" maxlength="32" value={typed()} onInput={(e) => setTyped(e.currentTarget.value)} /><button class="tool words" disabled={!lensName(typed())}>Keep</button></form>
      <Show when={changed()}><button class="tool words back" onClick={() => { at.restudy(id, `put ${now()} back as it was made`, undefined); }}>Put {now()} back as it was made</button></Show>
    </div>
  );
}

/** Up to four names beside this one, each counted from where the chart begins. */
export function CompareMenu(p: Asked): JSX.Element {
  const at = useShell(), { id } = p.at, MOST = 4, [typed, setTyped] = createSignal(''), on = () => at.holds(id).versus ?? [], can = (x: string) => x !== p.at.name() && at.instrument(x).kind === 'share';
  const flip = (x: string) => { const had = on().includes(x); if (!had && on().length >= MOST) { at.say(`${MOST} names beside one is as many as can be told apart`); return; } at.hold(id, { versus: had ? on().filter((y) => y !== x) : [...on(), x] }); };
  /** Those that match what is typed, or the ones in the same trade, which say most. */
  const rows = createMemo(() => { const { industry } = at.instrument(p.at.name()), some = typed().trim() ? hits(typed(), { instruments: at.about.instruments, spaces: [] }, 12).flatMap((h) => (h.do === 'name' ? [h.id] : [])) : at.about.instruments.filter((i) => i.industry === industry).map((i) => i.id); return [...new Set([...on(), ...some])].filter(can).slice(0, 12); });
  return (
    <div class="listmenu">
      <form onSubmit={(e) => { e.preventDefault(); const first = rows().find((x) => !on().includes(x)); if (first && typed().trim()) { flip(first); setTyped(''); } }}><input autofocus aria-label="A name to put beside this one" placeholder={`A name to put beside ${named(p.at.name())}`} value={typed()} onInput={(e) => setTyped(e.currentTarget.value)} /></form>
      <For each={rows()} fallback={<p class="quiet">{typed().trim() ? 'No company fits that.' : 'Type a name.'}</p>}>{(x) => <button class="pick many" role="menuitemcheckbox" aria-checked={on().includes(x)} onClick={() => flip(x)}><Name of={x} /></button>}</For>
      <p class="quiet">Each is counted in percent from the left edge of the chart, so moving the chart moves where they begin.</p>
    </div>
  );
}

/** One study on the chart: its colour, what it reads now, where it comes from and how often it has been right. */
function Slot(p: { at: PaneUse; study: Study; it: StudyAt; run: Running | undefined; ink: string; crowded: boolean; change: (to: StudyAt | undefined, run?: boolean) => void; can: boolean }): JSX.Element {
  const [open, setOpen] = createSignal(false), chart = chartAt(p.at.id), inputs = () => new Running(p.study, p.it.with).inputs, says = () => { chart.beat(); return !p.can ? 'This feed does not say who arrived for each trade' : p.crowded ? (p.study.place === 'foot' ? 'Drawn when nothing else is under the bars' : 'Drawn when the chart has more height') : p.run?.says(rupees) ?? ''; };
  const put = (n: number, to: number, run = false) => { const i = p.study.inputs[n]!; if (!Number.isFinite(to)) return; const step = i.step ?? 1, next = Math.max(i.least, Math.min(i.most, Math.round(to / step) * step)), all = inputs().map((v, m) => (m === n ? Number(next.toFixed(4)) : v)); p.change(all.every((v, m) => v === p.study.inputs[m]!.at) ? { of: p.study.key } : { of: p.study.key, with: all }, run); };
  return (
    <div class="slot" classList={{ open: open() }}>
      <button class="what" aria-expanded={open()} disabled={!p.study.inputs.length} onClick={() => setOpen(!open())}><i class="key" style={{ '--ink': p.ink }} /><b>{titleOf({ study: p.study, inputs: inputs() })}</b><small>{p.study.name}</small></button>
      <button class="tool" aria-label={`Take off ${p.study.name}`} title="Take it off" onClick={() => { setOpen(false); p.change(undefined); }}><Icon of="close" /></button>
      <p>{says()}</p>
      <div class="marks"><span title="Worked out by a fixed rule from the bars. No model has a part in it">Rule</span><span title="How often its readings came right on this name. Grades come once enough days have been played">Not graded yet</span></div>
      <Show when={open()}><div class="inputs"><For each={p.study.inputs}>{(i, n) => <label>{i.name}<span class="box"><button aria-label={`Less, ${i.name.toLowerCase()}`} onClick={() => put(n(), inputs()[n()]! - (i.step ?? 1), true)}><Icon of="minus" /></button><Typed text={String(inputs()[n()])} done={(typed) => { put(n(), typed ? Number(typed) : NaN); }} step={(by) => put(n(), inputs()[n()]! + by * (i.step ?? 1), true)} /><button aria-label={`More, ${i.name.toLowerCase()}`} onClick={() => put(n(), inputs()[n()]! + (i.step ?? 1), true)}><Icon of="plus" /></button></span></label>}</For></div></Show>
    </div>
  );
}

/** What is on the chart under its lens, and everything that could be. */
export function StudiesMenu(p: Asked): JSX.Element {
  const at = useShell(), { id } = p.at, MOST = 12, chart = chartAt(id), [typed, setTyped] = createSignal(''), mine = createMemo(() => at.studiesOn(id)), lens = () => at.lensOf(id);
  let find!: HTMLInputElement;
  const can = (s: Study) => s.needs !== 'sides' || at.about.can.tradeSide, write = (what: string, to: StudyAt[], run = false) => at.restudy(id, what, to, run);
  const add = (s: Study) => { if (mine().length >= MOST) { at.say(`${MOST} studies are as many as one chart can carry`); return; } write(`put ${s.name} on a chart`, [...mine(), { of: s.key }]); setTyped(''); find.focus(); };
  const change = (n: number) => (to: StudyAt | undefined, run = false) => { const was = studyOf(mine()[n]!.of)!.name; write(to ? `changed ${was}` : `took ${was} off a chart`, to ? mine().map((s, i) => (i === n ? to : s)) : mine().filter((_, i) => i !== n), run); };
  const found = createMemo(() => { const words = typed().toLowerCase().split(/\s+/).filter(Boolean); return STUDIES.filter((s) => { const all = `${s.key} ${s.name} ${s.short} ${s.words ?? ''} ${s.family}`.toLowerCase(); return words.every((w) => all.split(/[\s,%]+/).some((x) => x.startsWith(w)) || all.includes(` ${w}`)); }); });
  const inkOf = (n: number) => { chart.beat(); const run = chart.on()[n]; const d = run && chart.view?.drawn().find((x) => x.on === run); return d ? d.ink(Math.max(0, run.run.study.lines.findIndex((l) => l.ink === 'first')), chart.view!.bars.length - 1) : 'transparent'; };
  onMount(() => { if (matchMedia('(hover:hover)').matches) queueMicrotask(() => find.focus()); });
  return (
    <div class="studies">
      <div class="finds"><Icon of="search" /><input ref={find} type="search" enterkeyhint="done" autocomplete="off" spellcheck={false} aria-label="Find a study" placeholder={`Find one of ${STUDIES.length} studies`} value={typed()} onInput={(e) => setTyped(e.currentTarget.value)} onKeyDown={(e) => { const [first] = found(); if (e.key === 'Enter' && typed().trim() && first && can(first)) { e.preventDefault(); add(first); } }} /></div>
      <div class="all scroll">
        <Show when={!typed().trim()}><h3>On this chart under {lens()}</h3>
          <Index each={mine()} fallback={<p class="quiet">Nothing but the bars.</p>}>{(s, n) => <Slot at={p.at} study={studyOf(s().of)!} it={s()} can={can(studyOf(s().of)!)} run={chart.on()[n]?.run} ink={inkOf(n)} crowded={(chart.beat(), !!chart.view?.crowded.includes(chart.on()[n]?.id ?? ''))} change={change(n)} />}</Index>
          <Show when={at.arranged().studies[`${id}/${lens()}`]}><button class="tool words back" onClick={() => at.restudy(id, `put ${lens()} back as it was made`, undefined)}>Put {lens()} back as it was made</button></Show>
        </Show>
        <For each={FAMILIES}>{(family) => <Show when={found().some((s) => s.family === family)}><h3>{family}</h3><For each={found().filter((s) => s.family === family)}>{(s) => <button class="add" disabled={!can(s)} onClick={() => add(s)}><Icon of="plus" /><b>{s.short}</b><span>{s.name === s.short ? '' : s.name}</span></button>}</For></Show>}</For>
        <Show when={!found().length}><p class="quiet">No study goes by that.</p></Show>
      </div>
    </div>
  );
}
