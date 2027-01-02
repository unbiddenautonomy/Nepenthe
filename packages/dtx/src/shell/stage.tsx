/** A scene as the visitor meets it: the card before it, and the goal and the headlines while it is on. The laptop and the phone share them. */
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show, type JSX } from 'solid-js';
import type { Paise, Source } from '../contract/feed.ts';
import type { SceneNow } from '../contract/play.ts';
import { timeText } from '../desk/table.ts';
import { Change, count, Name, signed } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { Medal, MEDALS, type Won } from '../ui/medal.tsx';
import { named } from '../ui/mark.ts';
import { Panel } from '../ui/menu.tsx';
import { useShell, type Shell } from './state.ts';

/** Money to the rupee. A score is not read to the paisa. */
export const whole = (paise: Paise): string => `₹${count(Math.round(Math.abs(paise) / 100))}`;
export const inRupees = (paise: Paise): string => signed(Math.round(paise / 100), (n) => `₹${count(n)}`);
/** A sentence in which each name stands in braces, as on the wire. */
export const Told = (p: { text: string }): JSX.Element => <For each={p.text.split(/\{([^}]+)\}/)}>{(part, i) => (i() % 2 ? <Name of={part} /> : part)}</For>;
/** The word that stands where the pace does while the market is not running. */
export const stillWord = (at: Shell): string => ({ setting: 'Setting', ready: 'Ready', on: 'Paused', over: 'Over' })[at.stood()];
/** The same sentence as plain words. */
export const plainly = (text: string): string => text.replaceAll(/\{([^}]+)\}/g, (_, id: string) => named(id));

/** A card over the desk. It has the keyboard until it is gone, and gives it back. */
export function Card(p: { label: string; class: string; escape: () => void; children: JSX.Element }): JSX.Element {
  let el!: HTMLElement;
  onMount(() => {
    const before = document.activeElement as HTMLElement | null, own = () => { (el.querySelector<HTMLElement>('[data-first]') ?? el).focus({ preventScroll: true }); };
    // A pane that opens behind the card would take the keyboard, so the card asks for it back.
    const stray = (e: FocusEvent) => { if (!el.contains(e.target as Node)) own(); };
    own();
    document.addEventListener('focusin', stray);
    onCleanup(() => { document.removeEventListener('focusin', stray); before?.focus?.({ preventScroll: true }); });
  });
  // The desk behind is out of reach, so Tab goes round inside the card.
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); p.escape(); }
    if (e.key === 'Tab') { const all = [...el.querySelectorAll<HTMLElement>('button:not(:disabled),[tabindex="0"]')].filter((e) => e.offsetParent), end = e.shiftKey ? all[0] : all.at(-1); if (document.activeElement === end || document.activeElement === el) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0])?.focus(); } }
    e.stopPropagation();
  };
  return <div class="veil"><section ref={el} class={`stagecard ${p.class}`} role="dialog" aria-modal="true" aria-label={p.label} tabindex="-1" onKeyDown={keys}>{p.children}</section></div>;
}

/** What each medal asks for. */
const Lines = (p: { of: SceneNow }): JSX.Element => <ul class="medals"><For each={p.of.medals}>{(m, i) => <li><Medal of={(i() + 1) as Won} size={26} bare /><span><small>{MEDALS[(i() + 1) as Won]}</small><b class="num">{whole(m)}</b></span></li>}</For></ul>;

/** What a scene is about, and what it asks. The hours before it run behind this card. */
export function Brief(p: { of: SceneNow }): JSX.Element {
  const at = useShell(), first = at.about.day[0]!.from, set = () => (at.stood() === 'setting' ? Math.max(0, Math.min(1, (at.clock().time - first) / (p.of.from - first))) : 1), waiting = () => at.eager() && set() < 1;
  return (
    <Card label={`The scene: ${p.of.title}`} class="brief" escape={() => at.stage?.leave()}>
      <header><small>{p.of.family}</small><h3>{p.of.title}</h3></header>
      <div class="tale"><For each={p.of.story}>{(t) => <p><Told text={t} /></p>}</For></div>
      <p class="goal"><small>Your goal</small><Told text={p.of.goal} /></p>
      <Lines of={p.of} />
      <p class="note">Your score is what the account has made after every charge.<Show when={p.of.loss}>{(l) => <> A loss of {whole(l())} ends the scene without a medal.</>}</Show></p>
      <ul class="tips"><For each={p.of.tips}>{(t) => <li><Told text={t} /></li>}</For></ul>
      <footer>
        <button data-first class="main" style={{ '--set': `${set() * 100}%` }} aria-busy={set() < 1} onClick={at.begin}>{waiting() ? 'Starting as soon as it is set' : set() < 1 ? 'Start when it is set' : 'Start'}</button>
        <button class="plain" onClick={() => at.stage?.leave()}>Back to the market</button>
      </footer>
    </Card>
  );
}

/** Real milliseconds a headline of the scene stands over the desk. It stays on the list of what happened. */
const FLASH = 20_000;
export const SOURCES: Record<Source, string> = { filing: 'Exchange notice', wire: 'Newswire', talk: 'Talk' };
/** A line about one of the scene's names, where nobody can miss it, with who says so. Pressing it turns the desk to that name. */
function Flash(): JSX.Element {
  const at = useShell(), { scene } = at, [gone, setGone] = createSignal<number>();
  const latest = createMemo(() => scene && at.news().findLast((h) => h.instrument !== undefined && scene.names.includes(h.instrument) && h.time >= scene.from), undefined, { equals: (a, b) => a?.id === b?.id }), shown = () => { const h = latest(); return h && h.id !== gone() && at.stood() === 'on' ? h : undefined; };
  createEffect(() => { const h = latest(); if (h) { const timer = setTimeout(() => setGone(h.id), FLASH); onCleanup(() => clearTimeout(timer)); } });
  return (
    <Show when={shown()} keyed>{(h) => <div class="flash" data-source={h.source} role="alert">
      <button class="tells" title={`Turn to ${named(h.instrument!)}`} onClick={() => at.pick(h.instrument!)}><small>{SOURCES[h.source]}<time class="num">{timeText(h.time, 'clock')}</time></small><span><Told text={h.text} /></span></button>
      <button class="tool" aria-label="Put this line away" onClick={() => setGone(h.id)}><Icon of="close" /></button>
    </div>}</Show>
  );
}

/** What rang, where nobody can miss it, below a headline of the scene when there is one. Pressing it turns the desk to the name it is about. */
export function Calls(p: { turn?: (name: string) => void }): JSX.Element {
  const at = useShell();
  return (
    <div class="calls"><Flash /><For each={at.ringing()}>{(r) => <div class="flash rang" role="alert">
      <button class="tells" title={r.id ? `Turn to ${named(r.id)}` : 'An alert of yours'} onClick={() => { at.hush(r); if (r.id) (p.turn ?? at.pick)(r.id); }}><small><Icon of="bell" />Your alert<time class="num">{timeText(r.time, 'clock')}</time></small><span><Told text={r.text} /></span></button>
      <button class="tool" aria-label="Put this alert’s card away" onClick={() => at.hush(r)}><Icon of="close" /></button>
    </div>}</For></div>
  );
}

/** The goal while a scene is on: the time that is left, and how far the score is from each medal. Pressing it tells the goal again, and lets the visitor finish. */
export function Meter(p: { of: SceneNow }): JSX.Element {
  const at = useShell(), [open, setOpen] = createSignal(false), now = () => at.standing()!, [, , gold] = p.of.medals, low = -(p.of.loss ?? gold), high = gold * 1.12, place = (v: number) => Math.max(0, Math.min(100, (v - low) / (high - low) * 100));
  const left = createMemo(() => Math.max(0, p.of.to - Math.max(p.of.from, at.clock().time))), zero = place(0), over = () => at.stood() === 'over', worth = () => { const m = now().medal; return m ? `with ${MEDALS[m].toLowerCase()}` : 'without a medal'; };
  let from!: HTMLButtonElement;
  return (
    <>
      <button ref={from} class="meter" data-medal={now().medal} aria-haspopup="dialog" aria-expanded={open()} aria-label={`${p.of.title}. ${over() ? 'Over' : `${Math.ceil(left() / 60)} minutes left`}. Score ${inRupees(now().score)}, ${MEDALS[now().medal].toLowerCase()}`} onClick={() => { if (over()) at.uncover(false); else setOpen(!open()); }}>
        <span class="left num" classList={{ short: !over() && left() <= 60 }}>{over() ? 'Over' : timeText(left(), 'clock').slice(-5)}</span>
        <span class="gauge" aria-hidden="true"><i class="sofar" classList={{ under: now().score < 0 }} style={{ left: `${Math.min(zero, place(now().score))}%`, width: `${Math.abs(place(now().score) - zero)}%` }} /><i class="nothing" style={{ left: `${zero}%` }} /><For each={p.of.medals}>{(m, i) => <i class="asks" classList={{ won: now().medal > i() }} data-medal={i() + 1} style={{ left: `${place(m)}%` }} />}</For></span>
        <Change of={Math.round(now().score / 100)} show={(n) => `₹${count(n)}`} /><Medal of={now().medal} size={18} />
      </button>
      <Show when={open() && !over()}><Panel from={from} label={p.of.title} class="goalpanel" close={() => setOpen(false)}>
        <h3>{p.of.title}</h3><p><Told text={p.of.goal} /></p><Lines of={p.of} />
        <ul class="tips"><For each={p.of.tips}>{(t) => <li><Told text={t} /></li>}</For></ul>
        <footer><button class="main" onClick={() => setOpen(false)}>Go on</button><button class="plain" onClick={() => { setOpen(false); at.play?.end(); }}>Finish now, {worth()}</button></footer>
      </Panel></Show>
    </>
  );
}
