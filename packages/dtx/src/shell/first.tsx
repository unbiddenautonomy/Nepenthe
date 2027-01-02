/** The first minute: the card at the door, the hints that help a first trade along, and the tour. The laptop and the phone share them, each in its own words. */
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show, untrack, type JSX } from 'solid-js';
import { beside, Hints, SEEN, type Doing, type Hint, type Side } from '../desk/first.ts';
import { timeText } from '../desk/table.ts';
import { Change, count, Name } from '../ui/figures.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Back } from './between.tsx';
import { Card } from './stage.tsx';
import { useShell } from './state.ts';

const INDEX = 'NIFTY';
/** What holds for every day of this market, for whoever wants to know how it is made. */
const MADE: readonly [IconName, string, string][] = [
  ['trade', 'Orders make the prices', 'Every share has a real order book. The simulated traders send their orders to it, and so do you, and a price is wherever two of them met.'],
  ['lock', 'A day repeats exactly', 'The same day with the same orders gives the same trades, at any speed and in any browser. Tests check it in all of them.'],
  ['chart', 'Real names, made-up prices', 'The companies, their sectors, the exchange’s hours and its charges are real. Prices start from old closing levels, and from there this market goes its own way.'],
  ['eye', 'The truth is kept from you', 'What a share is worth and which story is true are known inside the market. No screen can read them until your day or your scene is over.'],
];

/** The card at the door. `go` takes the visitor to a chart of a name. */
export const Greeting = (p: { go: (name: string) => void; /** A phone visit is short, so its card leads with the scene. */ leads?: 'scene' }): JSX.Element => { const at = useShell(); return <Show when={at.greeting()}><Show when={at.returned() && at.play?.away} fallback={<Door {...p} />}>{(away) => <Back of={away()} />}</Show></Show>; };
function Door(p: { go: (name: string) => void; leads?: 'scene' }): JSX.Element {
  const at = useShell(), shares = at.about.instruments.filter((i) => i.kind === 'share').map((i) => i.id), quotes = new Map(shares.map((id) => [id, at.quoteOf(id)])), [made, setMade] = createSignal(false);
  /** The name with the most money going through it today. */
  const busiest = createMemo(() => shares.reduce((best, id) => ((quotes.get(id)!()?.value ?? 0) > (quotes.get(best)!()?.value ?? 0) ? id : best), shares[0]!)), index = at.has(INDEX) ? at.quoteOf(INDEX) : () => undefined;
  const scene = at.play?.scenes[0], { traders } = at.about, trade = () => { const name = busiest(); at.greet(false); p.go(name); };
  // Turning the card over would leave the keyboard with a button that is gone.
  createEffect(on(made, () => { document.querySelector<HTMLElement>('.greeting [data-first]')?.focus({ preventScroll: true }); }, { defer: true }));
  const door = (icon: IconName, name: string, says: JSX.Element, act: () => void, first = false): JSX.Element => <li><button class="door" {...(first ? { 'data-first': '' } : {})} onClick={act}><Icon of={icon} /><span><b>{name}</b><small>{says}</small></span><Icon of="right" /></button></li>;
  const trading = (first = false) => door('trade', 'Trade now', <Show when={!at.early()} fallback="Today’s market is open">Start on <Name of={busiest()} />, the busiest name today</Show>, trade, first);
  const staged = (first = false) => <Show when={scene && at.stage}>{door('play', 'Play a scene', <>{scene!.title}: {scene!.minutes} minutes and three medals</>, () => { at.greet(false); at.stage!.open(scene!.id); }, first)}</Show>, playing = p.leads === 'scene' && !!scene && !!at.stage;
  return (
    <Card label="Welcome" class="greeting" escape={() => (made() ? setMade(false) : at.greet(false))}>
      <Show when={!made()} fallback={<>
        <header><h3>How it is made</h3></header>
        <ul class="made"><For each={MADE}>{([icon, name, says]) => <li><Icon of={icon} /><span><b>{name}</b><small>{says}</small></span></li>}</For></ul>
        <footer><button data-first class="plain" onClick={() => setMade(false)}>Back</button></footer></>}>
        <header><h3>A trading desk on a simulated Indian market</h3></header>
        <p>{traders ? `About ${count(Math.round(traders / 100) * 100)} simulated traders make every price here.` : 'Every price here comes from a market of its own.'} The companies are real, the prices are not, and your money is paper.</p>
        <p class="running"><i class="light" aria-hidden="true" /><Show when={!at.early()} fallback="Playing the morning so far"><time class="num">{timeText(at.clock().time, 'clock')}</time><Show when={index()}>{(q) => <span><Name of={INDEX} /><Change of={(q().last / at.instrument(INDEX).previousClose - 1) * 100} after="%" /></span>}</Show></Show></p>
        <ul class="doors">
          <Show when={playing} fallback={<>{trading(true)}{staged()}</>}>{staged(true)}{trading()}</Show>
          {door('target', 'Take the tour', 'Six stops in about ninety seconds', () => { trade(); at.tour(0); })}
        </ul>
        <footer><button class="plain" onClick={() => setMade(true)}>How it is made</button></footer>
      </Show>
    </Card>
  );
}

/** How often a note looks where its thing has gone, and how long the desk has been without a card before the first hint, in real milliseconds. */
const LOOKS = 150, SETTLES = 450;
/** What is there and can be seen, of several things in the order they are wanted. */
const seenOf = (of: readonly string[]): DOMRect | undefined => { for (const s of of) for (const el of document.querySelectorAll(s)) { const r = el.getBoundingClientRect(); if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden') return r; } return undefined; };

/** A small note beside the thing it is about, which it points at. It follows it about, and never takes the keyboard. */
export function Note(p: { at: readonly string[]; class: string; label: string; of?: string; ways?: readonly Side[] | undefined; /** Lights the thing itself too. */ ring?: boolean; children: JSX.Element }): JSX.Element {
  let el!: HTMLElement;
  const [to, setTo] = createSignal<ReturnType<typeof beside> & { ring?: DOMRect }>();
  const look = () => {
    const at = seenOf(p.at), size = { w: el.offsetWidth, h: el.offsetHeight }, page = { w: innerWidth, h: innerHeight }, next = at ? { ...beside(at, size, page, p.ways), ring: at } : { x: Math.round((page.w - size.w) / 2), y: Math.round(page.h * 0.62 - size.h / 2), side: 'over' as const, tip: 0 };
    setTo((was) => (was && was.x === next.x && was.y === next.y && was.side === next.side && was.tip === next.tip && JSON.stringify(was.ring) === JSON.stringify(at) ? was : next));
  };
  onMount(() => { look(); const t = setInterval(look, LOOKS); addEventListener('resize', look); onCleanup(() => { clearInterval(t); removeEventListener('resize', look); }); });
  return (
    <>
      <Show when={p.ring && to()?.ring}>{(r) => <div class="tour-ring" aria-hidden="true" style={{ left: `${r().left - 3}px`, top: `${r().top - 3}px`, width: `${r().width + 6}px`, height: `${r().height + 6}px` }} />}</Show>
      <aside ref={el} class={`note-by ${p.class}`} role="status" aria-label={p.label} data-of={p.of} data-side={to()?.side} style={{ left: `${to()?.x ?? 0}px`, top: `${to()?.y ?? 0}px`, '--tip': `${to()?.tip ?? 0}px`, visibility: to() ? 'visible' : 'hidden' }}>{p.children}</aside>
    </>
  );
}

/** Where each hint points, and what it says. One that is left out has no use there. */
export type Says = Partial<Record<Hint, { at: readonly string[]; ways?: readonly Side[]; says: () => JSX.Element }>>;
/** One hint at a time, each once, at the moment it is of use. Only a visitor to free play is given any. */
export function HintNotes(p: { says: Says; ticket: () => boolean }): JSX.Element {
  const at = useShell(), hints = new Hints(), [on, setOn] = createSignal<Hint>();
  let calm = performance.now();
  const doing = (): Doing => { const { orders, positions, fills } = at.account(), c = at.clock(); return { first: !at.met('sent'), ticket: p.ticket(), sent: orders.length, filled: fills.length, holds: positions.some((x) => x.qty !== 0), slowed: c.tempo === 'moment' && c.cause?.of === 'headline' }; };
  const look = () => {
    const now = performance.now(), known = new Set(SEEN.filter((s) => at.met(s) || (s !== 'start' && s !== 'sent' && s !== 'tour' && !p.says[s])));
    if (at.covered() || at.touring() !== undefined || at.stage?.setting()) { calm = now; hints.close(now); setOn(undefined); return; }
    if (now - calm < SETTLES) return;
    const hint = hints.at(now, doing(), known);
    if (hint && !at.met(hint)) at.see(hint);
    setOn(hint);
  };
  if (at.door) onMount(() => { const t = setInterval(look, LOOKS); onCleanup(() => clearInterval(t)); });
  return <Show when={on()} keyed>{(hint) => { const { at: where, ways, says } = p.says[hint]!; return <Note at={where} ways={ways} class="nudge" label="A hint" of={hint}><p>{says()}</p><button class="tool" aria-label="Put this hint away" onClick={() => { hints.close(performance.now()); setOn(undefined); }}><Icon of="close" /></button></Note>; }}</Show>;
}

/** One stop of the tour. It is over when the visitor has done what it says, or had it shown. */
export interface Stop { name: string; at: readonly string[]; ways?: readonly Side[]; says: JSX.Element; done: () => boolean; show: () => void; /** Puts things back before the next. */ after?: () => void }
/** How long a stop that is done stays, to be seen, in real milliseconds. */
const LINGERS = 1500;
function StopNote(p: { stop: Stop; n: number; of: number }): JSX.Element {
  const at = useShell(), [done, setDone] = createSignal(false), next = () => at.tour(p.n + 1);
  let t: ReturnType<typeof setTimeout> | undefined;
  onMount(() => { const look = setInterval(() => { if (!done() && p.stop.done()) { setDone(true); at.see('tour'); t = setTimeout(next, LINGERS); } }, LOOKS); onCleanup(() => { clearInterval(look); clearTimeout(t); p.stop.after?.(); }); });
  return (
    <Note at={p.stop.at} ways={p.stop.ways} class="tour-stop" label={`The tour, stop ${p.n + 1} of ${p.of}`} ring>
      <header><small>Stop {p.n + 1} of {p.of}</small><b>{p.stop.name}</b><button class="tool" aria-label="Leave the tour" title="Leave the tour" onClick={() => at.tour(undefined)}><Icon of="close" /></button></header>
      <p>{p.stop.says}</p>
      <footer><Show when={!done()} fallback={<span class="did"><Icon of="check" />Done</span>}><button class="plain" onClick={() => p.stop.show()}>Show me</button></Show><button class={done() ? 'main' : 'plain'} onClick={next}>{done() ? 'Next' : 'Skip'}</button></footer>
    </Note>
  );
}
/** Ninety seconds and six stops, on the desk itself and with the market running. A stop is made as the tour comes to it, so that it knows how things stood. */
export function Tour(p: { stops: readonly (() => Stop)[]; end: JSX.Element; go: () => void }): JSX.Element {
  const at = useShell(), n = () => (at.covered() ? undefined : at.touring());
  return (
    <Show when={n() !== undefined}>
      <Show when={p.stops[n()!]} keyed fallback={<Note at={[]} class="tour-stop" label="The end of the tour"><header><b>That is the desk</b></header><p>{p.end}</p><footer><button class="main" onClick={() => { at.tour(undefined); p.go(); }}>Go on trading</button></footer></Note>}>{(make) => { const stop = untrack(make); return <StopNote stop={stop} n={untrack(n)!} of={p.stops.length} />; }}</Show>
    </Show>
  );
}
