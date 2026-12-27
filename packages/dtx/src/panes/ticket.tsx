/** The ticket: what to buy or sell, how, where to leave it, what it needs, and what to think of before it is sent. */
import { createSignal, For, Show, type JSX } from 'solid-js';
import { MOST_RISK, RANGES } from '../desk/plan.ts';
import type { Rows } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { count, rupees, signed } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { Choice } from '../ui/pane.tsx';
import { createOrder, keyOf, LASTS, MEASURES, money, PRODUCTS, TYPES, whole, type Leg, type OrderInHand } from './order.ts';

const keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];
/** A number that is typed, stepped with its two buttons, or stepped with the arrow keys. One that may be left out is empty without it, and its first step gives it a value of its own. */
export function Box(p: { id: string; label: string; aside?: JSX.Element; value: number | undefined; blank?: string; show: (n: number) => string; read: (text: string) => number | undefined; step: number; set: (n: number) => void; clear?: () => void; first?: () => void }): JSX.Element {
  const by = (way: number) => { const { value, step } = p; if (value === undefined) { p.first?.(); return; } p.set(Math.max(step, (way > 0 ? Math.floor(value / step) : Math.ceil(value / step)) * step + way * step)); }, text = () => (p.value === undefined ? '' : p.show(p.value));
  return (
    <div class="field"><span><label for={p.id}>{p.label}</label>{p.aside}<Show when={p.clear && p.value !== undefined}><button type="button" class="clear" aria-label={`No ${p.label.toLowerCase()}`} onClick={() => p.clear!()}><Icon of="close" /></button></Show></span>
      <span class="box"><button type="button" tabindex="-1" aria-label={`Less, ${p.label.toLowerCase()}`} onClick={() => by(-1)}><Icon of="minus" /></button>
        <input id={p.id} inputmode="decimal" autocomplete="off" placeholder={p.blank ?? ''} value={text()} onFocus={(e) => e.currentTarget.select()} onInput={(e) => { const typed = e.currentTarget.value.replaceAll(',', ''), n = p.read(typed); if (n !== undefined) p.set(n); else if (!typed.trim()) p.clear?.(); }} onChange={(e) => { e.currentTarget.value = text(); }}
          onKeyDown={(e) => { const way = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (way) { e.preventDefault(); by(e.shiftKey ? way * 10 : way); e.currentTarget.value = text(); } }} />
        <button type="button" tabindex="-1" aria-label={`More, ${p.label.toLowerCase()}`} onClick={() => by(1)}><Icon of="plus" /></button></span></div>
  );
}

const px = (n: number) => rupees(n / 100), LEG = { stop: 'Stop', target: 'Target' };
/** Hundredths of a percent a press moves by, and the most one may be away. */
const NUDGE = 5, WHOLE = 1e4;
/** How a stop or a target is written and read in each measure. */
export function legField(o: OrderInHand, leg: Leg) {
  const percent = () => o.by() === 'percent', value = () => o.leg(leg)?.n, away = () => { const at = o.legAt(leg); return at === undefined ? '' : percent() || o.by() === 'points' ? px(at) : `${signed((at / o.judged() - 1) * 100, (n) => n.toFixed(2))}%`; };
  return {
    label: LEG[leg], value, away, show: (n: number) => (percent() ? (n / 100).toFixed(2) : px(n)), read: (text: string) => { const n = money(text); return n && percent() ? Math.min(WHOLE, n) : n; }, step: () => (percent() ? NUDGE : o.i().tick),
    set: (n: number) => o.setApart(leg, n), clear: () => o.setLeg(leg, undefined), blank: () => { const had = o.kept()?.[leg]; return !o.opens() ? 'Closes' : had ? px(had) : 'None'; },
    /** A stop begins where the name's own range puts it, and a target twice as far as the stop. */
    first: () => { if (!o.opens()) return; if (leg === 'stop') { void o.byRange(); return; } const s = o.legAt('stop'), from = o.judged(), way = o.side() === 'buy' ? 1 : -1, far = s === undefined ? Math.round(from / 100 / o.i().tick) * o.i().tick : 2 * Math.abs(from - s); o.setLeg('target', from + way * far); },
  };
}
/** What comes before sending: the broker's answer to the last one, or what to think of now. */
export function Thoughts(p: { of: OrderInHand; most?: number }): JSX.Element {
  return (
    <div class="thoughts" role="status">
      <Show when={p.of.answer()}>{(a) => <p class="says" classList={{ good: a().good, bad: !a().good }}>{a().says}</p>}</Show>
      <Show when={!p.of.answer() || p.of.answer()!.good}><ul class="cautions" aria-label="Before you send"><For each={(p.of.answer() ? p.of.thoughts().filter((c) => c.tone === 'stop') : p.of.thoughts()).slice(0, p.most)}>{(c) => <li data-tone={c.tone}>{c.says}</li>}</For></ul></Show>
    </div>
  );
}
export const costText = (o: OrderInHand): string => { const r = o.reach(); return !r || !r.filled ? 'None' : `₹${px(r.cost)}`; };

export function Ticket(p: { at: PaneUse }): JSX.Element {
  let send!: HTMLButtonElement;
  const at = useShell(), o = createOrder(p.at.name, p.at.shown, () => queueMicrotask(() => send.focus({ preventScroll: true }))), [more, setMore] = createSignal(false), stop = legField(o, 'stop'), target = legField(o, 'target'), id = (of: string) => `${p.at.id}-${of}`;
  p.at.tell((): Rows => ({ title: 'ticket', of: p.at.name(), heads: [{ name: 'Field', as: 'text' }, { name: 'Value', as: 'text' }], rows: [['Name', named(p.at.name())], ['Side', o.side()], ['Product', o.product()], ['Type', o.type()], ['Shares', count(o.qty())], ...(o.priced() ? [['Price', px(o.price())]] : []), ...(o.waits() ? [['Trigger', px(o.trigger())]] : []), ...(['stop', 'target'] as const).flatMap((leg) => { const to = o.legAt(leg); return to === undefined ? [] : [[LEG[leg], px(to)]]; }), ['Margin needed', px(o.needs()?.needs ?? 0)], ['Charges', px(o.needs()?.charges.total ?? 0)], ['Cost to fill', costText(o)], ['At risk', o.risk() === undefined ? 'No stop' : px(o.risk()!)]] }));
  const leg = (f: ReturnType<typeof legField>, name: Leg) => <Box id={id(name)} label={f.label} aside={<small class="num">{f.away()}</small>} value={f.value()} blank={f.blank()} show={f.show} read={f.read} step={f.step()} set={f.set} clear={f.clear} first={f.first} />;
  const line = (name: string, value: () => string, title?: string) => <div title={title}><dt>{name}</dt><dd class="num">{value()}</dd></div>;
  return (
    <form class="form" onSubmit={(e) => { e.preventDefault(); void o.send(); }} onKeyDown={(e) => { if (e.key !== 'Enter') return; if (e.repeat) e.preventDefault(); else if ((e.target as Element).matches('input')) { e.preventDefault(); void o.send().then((ok) => { if (ok) send.focus({ preventScroll: true }); }); } }}>
      <div class="write scroll">
        <div class="sides" role="radiogroup" aria-label="Side"><For each={['buy', 'sell'] as const}>{(s) => <button type="button" role="radio" aria-checked={o.side() === s} data-side={s === 'buy' ? 'B' : 'S'} onClick={() => o.turn(s)}><kbd>{s === 'buy' ? 'B' : 'S'}</kbd>{s === 'buy' ? 'Buy' : 'Sell'}</button>}</For></div>
        <div class="pair"><Choice label="Product" of={keysOf(PRODUCTS)} at={keyOf(PRODUCTS, o.product())} pick={(k) => o.setProduct(PRODUCTS[k])} /><Choice label="Type" of={keysOf(TYPES)} at={keyOf(TYPES, o.type())} pick={(k) => o.setType(TYPES[k])} /></div>
        <div class="pair">
          <Box id={id('qty')} label="Shares" value={o.qty()} show={count} read={whole} step={o.i().lot} set={o.setQty} />
          <Show when={o.priced()} fallback={<Show when={o.type() === 'market'}><div class="field"><span>Price</span><span class="box fixed num">Market</span></div></Show>}><Box id={id('px')} label="Price" value={o.price()} show={px} read={money} step={o.i().tick} set={o.setPrice} /></Show>
          <Show when={o.waits()}><Box id={id('trigger')} label="Trigger" value={o.trigger()} show={px} read={money} step={o.i().tick} set={o.setTrigger} /></Show>
        </div>
        <div class="pair small"><div class="keys"><For each={[50, 100, 250]}>{(n) => <button type="button" onClick={() => o.setQty(n)}>{n}</button>}</For><button type="button" title={`As many shares as lose ₹${px(o.rules().risk)} at the stop`} onClick={() => void o.byRisk()}>By risk</button></div><Show when={o.priced()}><div class="keys"><For each={['bid', 'ask', 'last'] as const}>{(k) => <button type="button" onClick={() => { const v = o.quote()?.[k]; if (v) o.setPrice(v); }}>{k[0]!.toUpperCase() + k.slice(1)}</button>}</For></div></Show></div>
        <div class="pair legs" classList={{ off: !o.opens() }}>{leg(stop, 'stop')}{leg(target, 'target')}</div>
        <div class="pair small"><div class="keys"><button type="button" title="Puts the stop as far away as this name usually goes" disabled={!o.opens()} onClick={() => void o.byRange()}>{RANGES}× range</button><button type="button" title="The stop goes with the price, and never back" aria-pressed={o.follows()} disabled={!o.opens()} onClick={() => void o.follow(!o.follows())}>Follow</button></div>
          <div class="keys" role="radiogroup" aria-label="How the stop and the target are measured"><For each={keysOf(MEASURES)}>{(k) => <button type="button" role="radio" aria-checked={o.by() === MEASURES[k]} aria-label={k === '₹' ? 'At a price' : k === '%' ? 'In percent' : 'In points'} onClick={() => o.measure(MEASURES[k])}>{k}</button>}</For></div></div>
        <dl>
          {line('Margin', () => `₹${px(o.needs()?.needs ?? 0)}`)}{line('Free', () => `₹${px(o.needs()?.free ?? 0)}`)}
          {line('Charges', () => `₹${px(o.needs()?.charges.total ?? 0)}`)}{line('Cost to fill', () => costText(o), 'What trading at once costs against the middle of the market')}
          {line('At risk', () => (o.risk() === undefined ? (o.opens() ? 'No stop' : 'None') : `₹${px(o.risk()!)}`), 'What it loses at its stop, before charges')}{line('Value', () => `₹${px(o.qty() * o.judged())}`)}
        </dl>
        <button type="button" class="more" aria-expanded={more()} onClick={() => setMore(!more())}>{o.validity() === 'day' ? 'Waits for the day' : 'At once or not at all'}, {o.shows() && o.shows() < o.qty() ? `${count(o.shows())} shown at a time` : 'all of it shown'}<Icon of="down" /></button>
        <Show when={more()}><div class="pair rest">
          <div class="field"><span>It waits</span><Choice label="How long it waits" of={keysOf(LASTS)} at={keyOf(LASTS, o.validity())} pick={(k) => o.setValidity(LASTS[k])} /></div>
          <Box id={id('shows')} label="Shown at a time" value={o.shows() || undefined} blank="All" show={count} read={whole} step={o.i().lot} set={o.setShows} clear={() => o.setShows(0)} first={() => o.setShows(Math.ceil(o.qty() / 5 / o.i().lot) * o.i().lot)} />
          <Box id={id('rule')} label="Most to lose on a trade" value={o.rules().risk} show={px} read={(t) => { const n = money(t); return n && n <= MOST_RISK ? n : undefined; }} step={500_00} set={(n) => at.rule('changed the most to lose on a trade', { risk: Math.min(MOST_RISK, n) })} />
        </div></Show>
      </div>
      <Thoughts of={o} />
      <button ref={send} class="send" data-side={o.side() === 'buy' ? 'B' : 'S'}><span>{o.words()}</span><kbd>Enter</kbd></button>
    </form>
  );
}
