/** The three parts that never leave the screen: the status strip, the workspace keys and the timeline. */
import { For, type JSX } from 'solid-js';
import { Change, Name, Price, rupees } from '../../src/ui/figures.tsx';
import { Icon, type IconName } from '../../src/ui/icons.tsx';
import { due, fills, happened, indices, NOW, paces, profit, SIMULATED } from './sample.ts';

const line = (path: number[], wide: number, high: number): string => {
  const low = Math.min(...path), tall = Math.max(...path) - low || 1;
  return path.map((v, i) => `${i ? 'L' : 'M'}${(i / (path.length - 1) * wide).toFixed(1)} ${(high - 1 - (v - low) / tall * (high - 2)).toFixed(1)}`).join('');
};
export const Spark = (p: { path: number[]; way?: number }): JSX.Element =>
  <svg class="spark" classList={{ up: (p.way ?? 0) > 0, down: (p.way ?? 0) < 0 }} viewBox="0 0 48 16" preserveAspectRatio="none" aria-hidden="true"><path d={line(p.path, 48, 16)} vector-effect="non-scaling-stroke" /></svg>;

/** The needle reads the pace, from 1× on the left to 120× on the right, each doubling the same step. */
function Dial(p: { speed: number }): JSX.Element {
  const turn = (s: number) => -80 + 160 * Math.log2(s) / Math.log2(120), spot = (a: number, r: number) => [24 + r * Math.sin(a * Math.PI / 180), 24 - r * Math.cos(a * Math.PI / 180)].map((n) => n.toFixed(1)).join(' ');
  return (
    <svg class="dial" viewBox="0 0 48 28" aria-hidden="true">
      <path class="arc" d={`M${spot(-80, 20)}A20 20 0 0 1 ${spot(80, 20)}`} />
      <path class="lit" d={`M${spot(-80, 20)}A20 20 0 0 1 ${spot(turn(p.speed), 20)}`} />
      <For each={[1, 3, 10, 30, 120]}>{(s) => <path class="mark" d={`M${spot(turn(s), 16.5)}L${spot(turn(s), 13.5)}`} />}</For>
      <path class="needle" d={`M24 24L${spot(turn(p.speed), 17)}`} /><circle cx="24" cy="24" r="2.2" />
    </svg>
  );
}

export function Strip(): JSX.Element {
  return (
    <header class="strip">
      <div class="glass brand"><strong>DTX</strong><span class="mode" title="Free play: every product open, nothing scored">Free</span></div>
      <div class="glass clock"><time class="num">{NOW}</time><span>Thu 24 Dec<br /><b>Continuous trading</b></span></div>
      <div class="glass pace"><Dial speed={30} /><span><b class="num">30×</b><br />Normal</span></div>
      <div class="glass indices">
        <For each={indices}>{(x) => <div><Name of={x.id} simulated={SIMULATED} /><span class="figures"><Price of={x.last} /><Change of={x.change} after="%" /></span><Spark path={x.path} /></div>}</For>
      </div>
      <button class="command"><Icon of="search" /><span>Type a name, a function or an order</span><kbd>/</kbd></button>
      <div class="glass money"><span>Day</span><Change of={1984.1} show={(n) => `₹${rupees(n)}`} /><span class="free">Free</span><span class="num free">₹7,21,450</span></div>
      <div class="glass feed" title="Prices are simulated. The mark after every name says so too"><i aria-hidden="true" />SIM</div>
    </header>
  );
}

const SPACES = ['Trade', 'Charts', 'Options', 'Flow', 'Markets', 'News', 'Study', 'Play'];
export const Rail = (): JSX.Element =>
  <nav class="rail" aria-label="Workspaces"><For each={SPACES}>{(name, i) => <button aria-current={i() === 0 ? 'page' : undefined}><kbd>{i() + 1}</kbd>{name}</button>}</For><button class="last"><kbd>?</kbd>Keys</button></nav>;

/** What the assistant says when something matters, one line at a time. */
export const Squawk = (): JSX.Element =>
  <div class="squawk" role="status"><i class="light" aria-hidden="true" /><time class="num">10:46</time>
    <p>Bought 200 <Name of="RELIANCE" simulated={SIMULATED} /> at 1,381.20. The stop at 1,376.50 sits under the 10:40 low, and ₹940 is at risk.</p>
    <button><kbd>W</kbd>Why it moved</button></div>;

/** A moment as a share of the day from 09:00 to 15:45. */
const place = (clock: string): number => { const [h, m] = clock.split(':').map(Number); return (h! * 60 + m! - 540) / 405 * 100; };

export function Ribbon(): JSX.Element {
  const now = place('11:02'), most = Math.max(...profit.map(([, v]) => v)), least = Math.min(...profit.map(([, v]) => v)), y = (v: number) => 92 - 84 * (v - least) / (most - least);
  const button = (icon: IconName, name: string, key: string) => <button title={`${name} (${key})`} aria-label={name}><Icon of={icon} /></button>;
  return (
    <footer class="ribbon" aria-label="The day's timeline">
      <div class="glass drive">{button('pause', 'Pause', 'Space')}{button('step', 'Step one second', '.')}{button('next', 'Skip to the next event', 'N')}{button('lock', 'Hold one speed', 'L')}</div>
      <div class="glass day" style={{ '--now': `${now}%` }}>
        <div class="past" />
        <div class="session"><span style={{ width: `${place('09:15')}%` }} title="Pre-open, 09:00 to 09:15" /><span style={{ width: `${place('15:30') - place('09:15')}%` }} /><span style={{ width: `${100 - place('15:30')}%` }} title="Closing auction, 15:30 to 15:45" /></div>
        <For each={Array.from({ length: 13 }, (_, i) => 570 + i * 30)}>{(m) => {
          const clock = `${String(Math.floor(m / 60)).padStart(2, '0')}:${m % 60 ? 30 : '00'}`;
          return <span class="check" classList={{ gone: place(clock) <= now }} style={{ left: `${place(clock)}%` }} title={place(clock) <= now ? `Checkpoint ${clock}. Click to rewind here` : clock}>{m % 60 || Math.abs(place(clock) - now) < 4 ? '' : clock}</span>;
        }}</For>
        <For each={happened}>{(h, i) => <span class="flag" style={{ left: `${place(h.at)}%` }} title={h.what}><i aria-hidden="true" />{i() === happened.length - 1 ? <b>{h.what}</b> : null}</span>}</For>
        <For each={due}>{(h) => <span class="flag due" classList={{ back: h.at === '15:30' }} style={{ left: `${place(h.at)}%` }}><i aria-hidden="true" /><b>{h.what}</b></span>}</For>
        <svg class="profit" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path class="zero" d={`M0 ${y(0)}H${now}`} vector-effect="non-scaling-stroke" /><path d={profit.map(([t, v], i) => `${i ? 'L' : 'M'}${place(t).toFixed(2)} ${y(v).toFixed(1)}`).join('')} vector-effect="non-scaling-stroke" />
        </svg>
        <For each={fills}>{(f) => <i class="fill" data-side={f.side} style={{ left: `${place(f.at)}%` }} title={`${f.side === 'B' ? 'Bought' : 'Sold'} at ${f.at}`} />}</For>
        <div class="paces" title="How fast the day ran: tall is quick, low is a moment slowed down"><For each={paces}>{([from, to, pace]) => <i class={pace} style={{ left: `${place(from)}%`, width: `${place(to) - place(from)}%` }} />}</For></div>
        <div class="head"><span class="num">11:02</span></div>
      </div>
    </footer>
  );
}
