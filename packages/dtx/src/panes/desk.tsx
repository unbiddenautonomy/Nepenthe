/** Panes about the desk itself: its layouts, its keys, everything it can do, where its prices come from, and what a workspace is waiting for. */
import { createSignal, For, Show, type JSX } from 'solid-js';
import { FUNCTIONS, GROUPS } from '../desk/functions.ts';
import { toLink } from '../desk/saved.ts';
import { SPACES } from '../desk/spaces.ts';
import type { Rows } from '../desk/table.ts';
import { KeyFor, KeyList } from '../shell/keys.tsx';
import { useShell, type PaneUse } from '../shell/state.ts';
import { ACTION_NAMES, ACTIONS, keyFor } from '../desk/keys.ts';
import { Icon } from '../ui/icons.tsx';
import { alone } from '../ui/host.ts';
import { named } from '../ui/mark.ts';

export function Layouts(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), [name, setName] = createSignal(''), mine = () => at.arranged().mine;
  const keep = (e: Event) => { e.preventDefault(); const space = at.laid(), called = name().trim().slice(0, 40); if (!space || !called) return; at.alter(`kept the layout ${called}`, { mine: [...mine().filter((m) => m.name !== called), { name: called, space }] }); setName(''); at.say(`Kept ${called} on this device`); };
  const share = async () => { const space = at.laid(); if (!space) return; const link = `${location.origin}${location.pathname}#desk=${toLink(space)}`; try { await navigator.clipboard.writeText(link); at.say('Copied a link to this layout'); } catch { at.say('This page may not use the clipboard'); } };
  p.at.tell((): Rows => ({ title: 'Layouts', heads: [{ name: 'Layout', as: 'text' }], rows: mine().map((m) => [m.name]) }));
  return (
    <div class="scroll listing">
      <p>What you change here is kept on this device by itself. Keep a layout under a name to use it on any workspace.</p>
      <form onSubmit={keep}><input class="line" aria-label="A name for this layout" placeholder="A name for this layout" maxlength="40" value={name()} onInput={(e) => setName(e.currentTarget.value)} /><button class="tool words" disabled={!name().trim()}>Keep it</button></form>
      <For each={mine()} fallback={<p class="quiet">You have kept none yet.</p>}>{(m) => <div class="entry"><button onClick={() => at.lay(`opened the layout ${m.name}`, m.space)}>{m.name}</button><button class="tool" aria-label={`Forget ${m.name}`} title="Forget it" onClick={() => at.alter(`forgot the layout ${m.name}`, { mine: mine().filter((x) => x !== m) })}><Icon of="close" /></button></div>}</For>
      <div class="acts"><Show when={alone}><button onClick={() => void share()}>Copy a link to this layout</button></Show><button onClick={() => { const { [at.space()]: _, ...rest } = at.arranged().spaces; at.alter('put a workspace back', { spaces: rest }); }}>Put {SPACES[at.space() - 1]} back as it came</button></div>
    </div>
  );
}

export function Keys(p: { at: PaneUse }): JSX.Element {
  const at = useShell();
  p.at.tell((): Rows => ({ title: 'Keys', heads: [{ name: 'What it does', as: 'text' }, { name: 'Key', as: 'text' }], rows: ACTION_NAMES.map((a) => [ACTIONS[a][1], keyFor(a, at.arranged().keys)]) }));
  return <KeyList />;
}

export function Help(p: { at: PaneUse }): JSX.Element {
  const at = useShell();
  p.at.tell((): Rows => ({ title: 'Functions', heads: [{ name: 'Code', as: 'text' }, { name: 'Function', as: 'text' }, { name: 'Group', as: 'text' }, { name: 'State', as: 'text' }], rows: FUNCTIONS.map((f) => [f.code, f.name, f.group, f.later ?? 'Open it now']) }));
  return (
    <div class="scroll listing"><div class="helps">
      <p>Press <KeyFor of="command" /> and type a code, a company or plain words. <span class="num">{named('INFY')} GP</span> opens a chart and <span class="num">B {named('ITC')} 100 @ 280</span> fills the ticket.</p>
      <For each={GROUPS}>{(g) => <section><h3>{g}</h3><For each={FUNCTIONS.filter((f) => f.group === g)}>{(f) => <button disabled={!!f.later} title={f.later} onClick={() => (f.code === 'DATA' ? at.flip() : at.open(f.code === 'B' ? 'TICKET' : f.code))}><span class="num">{f.code}</span>{f.name}<Show when={f.later}><small>{f.later}</small></Show></button>}</For></section>}</For>
    </div></div>
  );
}

export function FeedStatus(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), { about } = at, can = about.can, yes = (b: boolean) => (b ? 'Yes' : 'Not yet');
  const lines = (): [string, string][] => [['Prices', about.simulated ? 'Simulated, order by order' : 'From an exchange'], ['Instruments', String(about.instruments.length)], ['Depth', Number.isFinite(can.depthLevels) ? `${can.depthLevels} levels` : 'Every level'], ['Who arrived for each trade', yes(can.tradeSide)], ['Your orders move the price', yes(can.orderImpact)], ['The clock can be turned', yes(can.clockControl)], ['News', yes(can.news)], ['Options', yes(can.chain)], ['Orders go to', 'A paper broker. No real broker is behind it']];
  p.at.tell((): Rows => ({ title: 'Feed', heads: [{ name: 'What', as: 'text' }, { name: 'Now', as: 'text' }], rows: lines() }));
  return (
    <div class="scroll listing">
      <p>{about.simulated ? 'No price here is real. Fifty order books run in this page, and about 2,000 simulated traders make every trade. The mark after each name says the same.' : 'These prices come from an exchange.'}</p>
      <dl class="facts"><For each={lines()}>{([k, v]) => <div><dt>{k}</dt><dd>{v}</dd></div>}</For></dl>
      <p class="quiet">Charts are drawn with <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView</a> Lightweight Charts.</p>
    </div>
  );
}

export const WAITING: Record<string, string> = { Options: 'Chains, payoffs and greeks on the index and on every company. They come with the options desk.', Markets: 'The heatmap, sectors, movers and breadth. They come with the living market.', News: 'The wire, and the box where you write a headline and watch the market take it in. They come with the living market.', Study: 'The models, their scores and your own trades to look back on. They come with the assistant.', Play: 'Scenes, roles, today’s market and Career. The first scenes come next.' };
export function Soon(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), name = () => p.at.choice() ?? SPACES[at.space() - 1]!;
  p.at.tell((): Rows => ({ title: name(), heads: [{ name: 'Workspace', as: 'text' }, { name: 'What it waits for', as: 'text' }], rows: [[name(), WAITING[name()] ?? '']] }));
  return (
    <div class="waiting"><h3>{name()}</h3><p>{WAITING[name()]}</p><p class="quiet">Until then you can put your own panes here.</p>
      <div><button class="tool words" onClick={() => at.open('GP')}>Open a chart</button><button class="tool words" onClick={() => at.open('WL')}>Open the watchlist</button><button class="tool words" onClick={() => at.go(1)}>Go to Trade <kbd>1</kbd></button></div></div>
  );
}
