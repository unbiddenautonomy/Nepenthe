/** The foot of the desk: a line that calls out what happens, and the whole day as a ribbon, with where it was fast and where it slowed. */
import { createMemo, createSignal, For, Show, type JSX } from 'solid-js';
import type { Tempo, Time } from '../contract/feed.ts';
import type { Happening } from '../desk/happened.ts';
import { timeText } from '../desk/table.ts';
import { count, signed } from '../ui/figures.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Panel } from '../ui/menu.tsx';
import { KeyFor, keyName } from './keys.tsx';
import type { Action } from '../desk/keys.ts';
import { Meter, plainly } from './stage.tsx';
import { useShell } from './state.ts';

const HALF = 1800, FIVE = 300, MINUTE = 60;
/** How near a press has to be to a mark to mean the mark, in pixels. */
const NEAR = 7;
export const TEMPOS: Record<Tempo, string> = { quiet: 'Quiet', normal: 'Normal', moment: 'Moment', hold: 'Live' };
/** The tempos that slow the day for something that is happening to the visitor. */
export const SLOWED: ReadonlySet<string> = new Set<Tempo>(['moment', 'hold']);
const clockText = (t: Time) => timeText(t, 'clock').slice(0, 5);

/** The lanes of the day: its sessions, what is scheduled, what has happened, the visitor's trading, the pace and the half hours. A scene has its own few minutes there and nothing else. */
export function Lanes(p: { bare?: boolean }): JSX.Element {
  let el!: HTMLDivElement;
  const at = useShell(), { day } = at.about, { scene } = at, first = scene?.from ?? day[0]!.from, last = day.at(-1)!.from, end = scene?.to ?? last + (last - day.at(-2)!.from) / 2, now = () => Math.max(first, Math.min(end, at.clock().time)), within = (t: Time) => t >= first && t <= end, step = scene ? FIVE : HALF, place = (t: Time) => (t - first) / (end - first) * 100, left = (t: Time) => ({ left: `${place(t)}%` });
  const marks = createMemo(() => at.story().filter((h) => (h.of === 'news' || h.of === 'watch' || h.of === 'alert') && within(h.time))), dots = createMemo(() => { const seen = new Set<string>(); return at.account().fills.filter((f) => { const key = `${Math.floor(f.time / MINUTE)} ${f.side}`; return !seen.has(key) && !!seen.add(key); }); }, undefined, { equals: (a, b) => a.length === b.length });
  const begins = scene?.from ?? day.find((s) => s.phase === 'trading')!.from, halves = Array.from({ length: Math.floor(((scene?.to ?? day.find((s) => s.phase === 'closing')!.from) - begins) / step) + 1 }, (_, i) => Math.ceil(begins / step) * step + i * step).filter((t) => !scene || t < end);
  const bands = day.slice(0, -1).map((s, i) => ({ phase: s.phase, from: Math.max(first, s.from), to: Math.min(end, day[i + 1]!.from) })).filter((b) => b.to > b.from);
  const profit = createMemo(() => {
    const { worth } = at.ran(), { start } = at.account().funds, points = worth.map(([t, w]) => [place(Math.min(end, t)), w - start] as const), high = Math.max(1, ...points.map(([, v]) => v)), low = Math.min(-1, ...points.map(([, v]) => v)), y = (v: number) => 96 - 92 * (v - low) / (high - low);
    return points.some(([, v]) => v) ? { zero: y(0), line: points.map(([x, v], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y(v).toFixed(1)}`).join('') } : undefined;
  });
  const stretches = createMemo(() => [...at.ran().stretches]), labelled = createMemo(() => at.ahead().filter((c) => !c.stage && within(c.time)));

  const look = at.lookBack;
  const timeAt = (e: PointerEvent): Time => { const r = el.getBoundingClientRect(), t = first + (e.clientX - r.left) / r.width * (end - first), close = marks().find((m) => Math.abs(m.time - t) / (end - first) * r.width < NEAR); return close?.time ?? t; };
  const press = (e: PointerEvent) => {
    if (e.button) return;
    const t = timeAt(e);
    if (t > now()) { at.say(`${clockText(t)} has not happened yet`); return; }
    el.setPointerCapture(e.pointerId);
    look(t);
    const mark = marks().find((m) => m.time === t);
    if (mark?.id) at.pick(mark.id);
  };
  const drag = (e: PointerEvent) => { if (el.hasPointerCapture(e.pointerId)) look(Math.min(now(), timeAt(e))); };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -MINUTE, ArrowRight: MINUTE, PageUp: step, PageDown: -step }[e.key], from = at.past() ?? now();
    if (e.key === 'Home') look(first); else if (e.key === 'End' || (e.key === 'Escape' && at.past() !== undefined)) at.lookBack(undefined); else if (by) { if (from + by >= now()) at.lookBack(undefined); else look(from + by); } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div ref={el} class="lanes" classList={{ bare: p.bare === true }} style={{ '--now': `${place(now())}%` }} role="slider" tabindex="0" aria-label="The day so far. Look back at a moment with the arrow keys" aria-valuemin={first} aria-valuemax={now()} aria-valuenow={at.past() ?? now()} aria-valuetext={at.past() === undefined ? `Now, ${clockText(now())}` : clockText(at.past()!)}
      onPointerDown={press} onPointerMove={drag} onKeyDown={key}>
      <div class="wash" />
      <For each={bands}>{(b) => <span class="band" data-phase={b.phase} style={{ ...left(b.from), width: `${place(b.to) - place(b.from)}%` }} />}</For>
      <For each={halves}>{(t) => <span class="half num" classList={{ gone: t <= now() }} style={left(t)}><Show when={t % (scene ? (p.bare ? 2 : 1) * step : (p.bare ? 4 : 2) * HALF) === 0}>{clockText(t)}</Show></span>}</For>
      <For each={labelled()}>{(c) => <span class="flag due" classList={{ late: place(c.time) > 82 }} style={left(c.time)} title={`${clockText(c.time)}. ${c.text}`}><i aria-hidden="true" /><b>{c.mark}</b></span>}</For>
      <For each={marks()}>{(m) => <span class="flag" data-of={m.of} style={left(m.time)} title={`${clockText(m.time)}. ${m.text}`}><i aria-hidden="true" /></span>}</For>
      <Show when={profit()}>{(line) => <svg class="profit" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="zero" d={`M0 ${line().zero}H${place(now())}`} vector-effect="non-scaling-stroke" /><path d={line().line} vector-effect="non-scaling-stroke" /></svg>}</Show>
      <For each={dots()}>{(f) => <i class="dot" data-side={f.side === 'buy' ? 'B' : 'S'} style={left(f.time)} title={`${f.side === 'buy' ? 'Bought' : 'Sold'} at ${clockText(f.time)}`} />}</For>
      <div class="tempos" title="How fast the day ran. Tall is quick, and low is a moment that was slowed"><For each={stretches()}>{(s, i) => <i data-tempo={s.tempo} style={{ ...left(s.from), width: `${place(i() === stretches().length - 1 ? now() : s.to) - place(s.from)}%` }} />}</For></div>
      <div class="head" style={left(now())}><span class="num">{clockText(now())}</span></div>
      <Show when={at.past()}>{(t) => <div class="head then" classList={{ late: place(t()) > 88 }} style={left(t())}><span class="num">{clockText(t())}</span></div>}</Show>
    </div>
  );
}

/** What slowed the day, or what sets its pace. */
export function paceText(at: ReturnType<typeof useShell>): string {
  const { tempo, cause } = at.clock();
  if (at.stood() !== 'on') return at.stood() === 'over' ? at.over : 'The hours before the scene';
  if (at.paused()) return 'The market is paused';
  if (!tempo) return `Held at ${at.clock().speed}×`;
  const why: Partial<Record<NonNullable<typeof cause>['of'], string>> = { headline: 'a headline on a name you watch', level: 'a level was crossed', order: 'the price is close to an order of yours', fill: 'your order is filling', ticket: 'you have a ticket in hand', auction: 'an auction is about to match', open: 'trading has just opened', halt: 'trading is halted' };
  return cause && SLOWED.has(tempo) ? `Slowed, because ${why[cause.of]}` : at.scene ? 'The scene sets its own pace' : tempo === 'quiet' ? 'Quick, because nothing you watch is stirring' : 'An ordinary stretch';
}

// A component and not a function, so that a button stays the same button while the clock goes on.
function Turn(p: { icon: IconName; name: string; of: Action; act: () => void; lit?: boolean }): JSX.Element { const at = useShell(); return <button title={`${p.name} (${keyName(at, p.of)})`} aria-label={p.name} aria-pressed={p.lit} onClick={() => p.act()}><Icon of={p.icon} /></button>; }

export function Ribbon(): JSX.Element {
  const at = useShell(), held = () => at.held() !== undefined;
  return (
    <footer class="ribbon" aria-label="The day’s timeline">
      <Show when={at.controls}><div class="glass turns">
        <Turn icon={at.paused() ? 'play' : 'pause'} name={at.paused() ? 'Go on' : 'Pause'} of="pause" act={at.pause} /><Turn icon="step" name="Step one second" of="step" act={() => at.step(1)} /><Show when={!at.scene}><Turn icon="next" name="Skip to the next event" of="skip" act={at.skip} /></Show>
        <Turn icon="lock" name={!held() ? 'Hold this pace' : at.scene ? 'Let the scene set the pace' : 'Let the director set the pace'} of="direct" lit={held()} act={() => { if (held()) at.direct(); else at.holdPace(); }} />
      </div></Show>
      <div class="glass whole"><Lanes /></div>
    </footer>
  );
}

const RECENT = 40, KINDS: Record<Happening['of'], string> = { trade: 'Your trading', alert: 'Your alerts', news: 'News', session: 'The session', watch: 'Prices you watch' };
/** The latest first. Pressing one looks back at its moment. */
export function Recent(p: { done?: () => void }): JSX.Element {
  const at = useShell(), all = () => at.story().slice(-RECENT).reverse();
  return <ol class="recent scroll"><For each={all()} fallback={<li class="empty">Nothing has happened yet.</li>}>{(h) => <li data-of={h.of}><button onClick={() => { if (h.id) at.pick(h.id); at.lookBack(h.time); p.done?.(); }}><i title={KINDS[h.of]} aria-hidden="true" /><time class="num">{clockText(h.time)}</time><span>{h.text}</span></button></li>}</For></ol>;
}

export function SquawkLine(): JSX.Element {
  const at = useShell(), [open, setOpen] = createSignal(false), worth = () => at.account().funds.worth - at.account().funds.start;
  let from!: HTMLButtonElement;
  return (
    <div class="callout" data-of={at.line()?.of}>
      <button ref={from} class="says" aria-haspopup="dialog" aria-expanded={open()} title="Everything that happened today" onClick={() => setOpen(!open())}>
        <i class="light" aria-hidden="true" /><Show when={at.line()} fallback={<span role="status">{at.scene ? plainly(at.scene.goal) : 'The squawk line calls out your fills, the news on names you watch, and what the session does.'}</span>}>{(l) => <><time class="num">{clockText(l().time)}</time><span role="status">{l().text}</span></>}</Show>
      </button>
      {/* Here and not beside the timeline, whose hours would move under the hand. */}
      <Show when={at.past()} fallback={<span class="why quiet">{paceText(at)}</span>}>{(t) => <><span class="quiet">Looking back at <b class="num">{clockText(t())}</b></span><button class="back" onClick={() => at.lookBack(undefined)}>Back to now<KeyFor of="now" /></button></>}</Show>
      <Show when={at.scene}>{(s) => <Meter of={s()} />}</Show>
      <Show when={!at.scene && at.stood() === 'over'}><button class="back" onClick={() => at.uncover(false)}>See how it went</button></Show>
      <Show when={!at.scene && at.account().fills.length}><span class="num quiet">Day {signed(worth() / 100, (n) => `₹${count(Math.round(n))}`)}</span></Show>
      <Show when={open()}><Panel from={from} label="Everything that happened today" class="history" close={() => setOpen(false)}><Recent done={() => setOpen(false)} /></Panel></Show>
    </div>
  );
}
