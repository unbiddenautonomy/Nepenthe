/** The bar that never leaves the screen: the mode, the market's clock and pace, two indices and the gauge, the command line, the account and the feed. */
import { createSignal, For, Show, type JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import type { Phase } from '../contract/feed.ts';
import { timeText } from '../desk/table.ts';
import { Change, Name, Price, rupees, signed } from '../ui/figures.tsx';
import { Panel } from '../ui/menu.tsx';
import { CommandLine } from './command.tsx';
import { EndButton } from '../after/parts.tsx';
import { KeyFor } from './keys.tsx';
import { SPEEDS } from '../desk/saved.ts';
import { paceText, SLOWED, TEMPOS } from './ribbon.tsx';
import { stillWord } from './stage.tsx';
import { useShell } from './state.ts';

const PHASES: Record<Phase, string> = { 'pre-open': 'Pre-open auction', 'trading': 'Continuous trading', 'halt': 'Halted', 'closing': 'Closing auction', 'after': 'Closed' };
const DATE = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const dateText = (date: string): string => DATE.format(new Date(`${date}T00:00:00Z`)).replace(',', '');

/** The needle reads the pace, from 1× on the left to 120× on the right, each doubling the same step. At rest it lies below the first. */
function Dial(p: { speed: number }): JSX.Element {
  const turn = (s: number) => (s < 1 ? -96 : -80 + 160 * Math.log2(s) / Math.log2(120)), spot = (a: number, r: number) => [24 + r * Math.sin(a * Math.PI / 180), 24 - r * Math.cos(a * Math.PI / 180)].map((n) => n.toFixed(1)).join(' ');
  return (
    <svg class="dial" viewBox="0 0 48 28" aria-hidden="true">
      <path class="arc" d={`M${spot(-80, 20)}A20 20 0 0 1 ${spot(80, 20)}`} />
      <Show when={p.speed >= 1}><path class="lit" d={`M${spot(-80, 20)}A20 20 0 0 1 ${spot(turn(p.speed) + 0.1, 20)}`} /></Show>
      <For each={[...SPEEDS]}>{(s) => <path class="mark" d={`M${spot(turn(s), 16.5)}L${spot(turn(s), 13.5)}`} />}</For>
      <path class="needle" d={`M24 24L${spot(turn(p.speed), 17)}`} /><circle cx="24" cy="24" r="2.2" />
    </svg>
  );
}

function Pace(): JSX.Element {
  const at = useShell(), [open, setOpen] = createSignal(false);
  let from!: HTMLButtonElement;
  return (
    <>
      <button ref={from} class="glass pace" aria-haspopup="menu" aria-expanded={open()} title={paceText(at)} onClick={() => setOpen(!open())}>
        <Dial speed={at.clock().speed} /><span><b class="num">{at.paused() ? stillWord(at) : `${at.clock().speed}×`}</b><br />{at.stood() !== 'on' ? (at.scene ? 'Scene' : 'The day') : at.paused() ? 'Space goes on' : at.held() ? 'Held' : at.scene && !SLOWED.has(at.clock().tempo ?? '') ? 'Scene' : TEMPOS[at.clock().tempo ?? 'normal']}</span>
      </button>
      <Show when={open()}><Panel from={from} label="Pace" menu close={() => setOpen(false)}>
        <button onClick={() => { at.pause(); setOpen(false); }}>{at.paused() ? 'Go on' : 'Pause'}<KeyFor of="pause" /></button>
        <button onClick={() => at.step(1)}>One second<KeyFor of="step" /></button><Show when={!at.scene}><button onClick={() => { at.skip(); setOpen(false); }}>To the next event<KeyFor of="skip" /></button></Show><hr />
        <button role="menuitemradio" aria-checked={at.held() === undefined} onClick={() => { at.direct(); setOpen(false); }}>{at.scene ? 'The scene’s own' : 'The director'}<small>slow when it matters</small><KeyFor of="direct" /></button>
        <For each={at.speeds}>{(s) => <button role="menuitemradio" aria-checked={at.held() === s} onClick={() => { at.run(s); setOpen(false); }}>{s}×<small>{s === 1 ? 'as it happens' : at.scene ? 'at most' : `a session in ${Math.round(375 / s)} min`}</small></button>}</For>
        <Show when={!at.scene && at.stood() === 'on'}><hr /><EndButton class="ends" done={() => setOpen(false)} /></Show>
      </Panel></Show>
    </>
  );
}

const Index = (p: { id: string }): JSX.Element => {
  const at = useShell(), quote = at.quoteOf(p.id), before = at.instrument(p.id).previousClose;
  return <div><Name of={p.id} /><Show when={quote()} fallback={<span class="figures num">…</span>}>{(q) => <span class="figures"><Price of={q().last / 100} /><Show when={!at.instrument(p.id).gauge} fallback={<span class="num">{signed((q().last / before - 1) * 100)}%</span>}><Change of={(q().last / before - 1) * 100} after="%" /></Show></span>}</Show></div>;
};

export function Strip(): JSX.Element {
  const at = useShell(), day = () => { const { worth, start } = at.account().funds; return (worth - start) / 100; };
  return (
    <header class="strip">
      <Dynamic component={at.door ? 'button' : 'div'} class="glass brand" {...(at.door ? { title: 'What this desk is, and the tour', onClick: () => at.greet(true) } : {})}><strong>DTX</strong><Show when={at.scene} fallback={<span class="mode" title="Free play: every product is open and nothing is scored">Free</span>}>{(s) => <span class="mode staged" title={`A scene: ${s().title}. Free play waits meanwhile`}>Scene</span>}</Show></Dynamic>
      <div class="glass clock"><time class="num">{timeText(at.clock().time, 'clock')}</time><span>{dateText(at.clock().date)}<br /><b>{PHASES[at.clock().phase]}</b></span></div>
      <Show when={at.controls}><Pace /></Show>
      <div class="glass indices"><For each={['NIFTY', 'BANKNIFTY', 'INDIAVIX'].filter(at.has)}>{(id) => <Index id={id} />}</For></div>
      <CommandLine />
      <button class="glass money" title="Your paper account" onClick={() => at.open('FUNDS')}><span>Day</span><Change of={day()} show={(n) => `₹${rupees(n)}`} /><span class="free">Free</span><span class="num free">₹{rupees(at.account().funds.free / 100)}</span></button>
      <button class="glass feed" classList={{ still: at.paused() }} title={at.simulated ? 'Prices are simulated. The mark after every name says so too' : 'Live prices'} onClick={() => at.open('FEED')}><i aria-hidden="true" />{at.simulated ? 'SIM' : 'LIVE'}</button>
    </header>
  );
}
