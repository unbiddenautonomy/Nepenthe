/** One line that takes a name, a function or a whole order. It opens on a slash, and shows what each word would do before it is done. */
import { createMemo, createSignal, For, onCleanup, onMount, Show, type JSX } from 'solid-js';
import type { Draft } from '../desk/command.ts';
import { hits, type Hit } from '../desk/command.ts';
import { functionOf } from '../desk/functions.ts';
import { studyOf } from '../study/studies.ts';
import { LENSES } from '../desk/charts.ts';
import { SCANS } from '../desk/screen.ts';
import { SPACES } from '../desk/spaces.ts';
import { Change, count, Name, Price, Real, rupees } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { KeyFor } from './keys.tsx';
import { alertAt } from '../panes/alerts.tsx';
import { openFunction, openLens, openStudy } from './open.ts';
import { useShell } from './state.ts';

export const orderText = (o: Draft): string => `${o.side === 'buy' ? 'Buy' : 'Sell'} ${o.qty ? count(o.qty) : ''}`.trimEnd();
const terms = (o: Draft): string => ({ 'market': 'at market', 'limit': `at ${rupees((o.price ?? 0) / 100)}`, 'stop': `once it trades at ${rupees((o.trigger ?? 0) / 100)}`, 'stop limit': `at ${rupees((o.price ?? 0) / 100)}, once it trades at ${rupees((o.trigger ?? 0) / 100)}` })[o.type];

const Last = (p: { id: string }): JSX.Element => {
  const at = useShell(), quote = at.quoteOf(p.id), before = at.instrument(p.id).previousClose;
  return <Show when={quote()}>{(q) => <span class="last"><Price of={q().last / 100} /><Change of={(q().last / before - 1) * 100} after="%" /></span>}</Show>;
};

export function CommandLine(): JSX.Element {
  const at = useShell(), [text, setText] = createSignal(''), [open, setOpen] = createSignal(false), [on, setOn] = createSignal(0);
  let input!: HTMLInputElement, before: Element | null = null;
  const name = () => at.nameIn(at.here()), starts = (): Hit[] => ['GP', 'Q', 'TICKET', 'POS', 'KEYS'].map((code) => ({ do: 'function', of: functionOf(code)!, ...(code === 'POS' || code === 'KEYS' ? {} : { id: name() }) }));
  const found = createMemo((): Hit[] => (!open() ? [] : text().trim() ? hits(text(), { instruments: at.about.instruments, now: name(), spaces: SPACES, lenses: at.arranged().lenses.map((l) => l.name), scans: at.arranged().scans.map((s) => s.name) }) : starts()));
  const close = (back = true) => { setOpen(false); setText(''); setOn(0); if (back) { input.blur(); if (before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus({ preventScroll: true }); } };
  onMount(() => {
    const call = () => { if (document.activeElement !== input) before = document.activeElement; input.focus(); };
    document.addEventListener('dtx:command', call);
    onCleanup(() => document.removeEventListener('dtx:command', call));
  });

  function act(hit: Hit | undefined, apart: boolean): void {
    if (!hit) return;
    if (hit.do === 'function' && hit.of.later) return;
    close();
    if (hit.do === 'space') at.go(hit.at);
    else if (hit.do === 'name') { if (hit.interval || apart) at.open('GP', { name: hit.id, apart, ...(hit.interval ? { interval: hit.interval } : {}) }); else at.pick(hit.id); }
    else if (hit.do === 'order') at.write(hit.order);
    else if (hit.do === 'study') openStudy(at, hit.key, hit.with);
    else if (hit.do === 'lens') openLens(at, hit.name);
    else if (hit.do === 'alert') void alertAt(at, hit.id, hit.px);
    else if (hit.do === 'scan') at.hold(at.open('SCAN'), { choice: hit.scan });
    else openFunction(at, hit.of.code, { apart, ...(hit.id ? { name: hit.id } : {}), ...(hit.interval ? { interval: hit.interval } : {}) });
  }
  const keyed = (e: KeyboardEvent) => {
    const n = found().length, step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && n) { e.preventDefault(); setOn((on() + step + n) % n); }
    else if (e.key === 'Enter') { e.preventDefault(); act(found()[on()], e.shiftKey); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab' && open() && text()) { const h = found()[on()]; if (h?.do === 'name') { e.preventDefault(); setText(`${h.id} `); setOn(0); } }
    if (e.key !== 'Escape') e.stopPropagation();
  };
  const row = (hit: Hit): JSX.Element => {
    switch (hit.do) {
      case 'name': return <><b><Name of={hit.id} />{hit.interval ? ` ${hit.interval}` : ''}</b><span>{at.instrument(hit.id).kind === 'index' ? 'Index' : <Real name={at.instrument(hit.id).name} />}</span><Last id={hit.id} /></>;
      case 'order': return <><b classList={{ up: hit.order.side === 'buy', down: hit.order.side === 'sell' }}>{orderText(hit.order)} <Name of={hit.order.instrument} /></b><span>{hit.order.qty ? terms(hit.order) : 'Open the ticket'}</span><small>Fills the ticket</small></>;
      case 'space': return <><b>{SPACES[hit.at - 1]}</b><span>Workspace</span><kbd>{hit.at}</kbd></>;
      case 'study': { const s = studyOf(hit.key)!; return <><b>{s.short}{hit.with ? ` ${hit.with.join(' ')}` : ''}</b><span>{s.name}</span><small>Goes on the chart</small></>; }
      case 'lens': return <><b>{hit.name}</b><span>{LENSES.find((l) => l.name === hit.name)?.asks ?? 'A lens of your own'}</span><small>Lens</small></>;
      case 'alert': return <><b>Alert <Name of={hit.id} /></b><span>when it trades at <span class="num">{rupees(hit.px / 100)}</span></span><small>Tells you</small></>;
      case 'scan': return <><b>{hit.name}</b><span>{SCANS.find((s) => s.name === hit.scan)?.about ?? 'A scan of your own'}</span><small>Scan</small></>;
      default: return <><b>{hit.id ? <Name of={hit.id} /> : null} {hit.of.name}</b><span class="code">{hit.of.code}</span><Show when={hit.of.later}><small>{hit.of.later}</small></Show></>;
    }
  };
  return (
    <div class="command" classList={{ open: open(), told: !!at.said() && !open() }} role="search">
      <Icon of="search" />
      <input ref={input} type="text" role="combobox" aria-label="Command line" aria-expanded={open()} aria-controls="hits" aria-activedescendant={open() && found().length ? `hit-${on()}` : undefined} autocomplete="off" spellcheck={false} enterkeyhint="go"
        placeholder={open() ? `${named('RELIANCE')}, ${named('INFY')} 5m, option chain, B ${named('ITC')} 100 @ 280` : 'Type a name, a function or an order'} value={text()} onFocus={() => setOpen(true)} onBlur={() => close(false)} onInput={(e) => { setText(e.currentTarget.value); setOn(0); }} onKeyDown={keyed} />
      <p class="said" role="status">{at.said()}</p>
      <Show when={!open()}><KeyFor of={at.said().includes('Undo') ? 'undo' : 'command'} /></Show>
      <Show when={open()}>
        <div class="hits" id="hits" role="listbox" aria-label="What this could mean">
          <For each={found()} fallback={<p class="none">Nothing goes by that. Try a company, a word such as chart, or an order such as <span class="num">B {named('ITC')} 100 @ 280</span></p>}>{(hit, i) => (
            <div role="option" id={`hit-${i()}`} aria-selected={on() === i()} aria-disabled={hit.do === 'function' && !!hit.of.later} onPointerMove={() => setOn(i())} onPointerDown={(e) => { e.preventDefault(); act(hit, e.shiftKey); }}>{row(hit)}</div>
          )}</For>
          <p class="foot"><kbd>Enter</kbd> opens it <kbd>Shift Enter</kbd> beside this pane <kbd>Esc</kbd> back</p>
        </div>
      </Show>
    </div>
  );
}
