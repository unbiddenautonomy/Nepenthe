/** The other face of a pane: its numbers in a table that can be copied, kept as a file, and read out by a screen reader. */
import { createMemo, createSignal, For, onCleanup, onMount, Show, type Accessor, type JSX } from 'solid-js';
import { fileName, timeText, toText, type Cell, type Head, type Rows } from '../desk/table.ts';
import { count, rupees, signed } from '../ui/figures.tsx';
import { called, named } from '../ui/mark.ts';
import { alone } from '../ui/host.ts';
import { useShell } from './state.ts';

const written = (cell: Cell, as: Head['as']): string => (as === 'name' ? named(String(cell)) : typeof cell === 'string' ? cell : as === 'price' ? rupees(cell / 100) : as === 'percent' ? `${signed(cell)}%` : as === 'time' ? timeText(cell) : as === 'number' ? cell.toFixed(2).replace('-', '−') : count(cell));
/** Rows drawn above and below the ones in view. */
const SPARE = 12;

export function Face(p: { rows: Accessor<Rows> | undefined; close: () => void }): JSX.Element {
  const at = useShell(), [top, setTop] = createSignal(0), [tall, setTall] = createSignal(400), [high, setHigh] = createSignal(28);
  let scroll!: HTMLDivElement;
  onMount(() => { const see = () => { setTall(scroll.clientHeight); setHigh(parseFloat(getComputedStyle(scroll).getPropertyValue('--row')) || 28); }, watch = new ResizeObserver(see); watch.observe(scroll); see(); onCleanup(() => watch.disconnect()); });
  const table = createMemo((): Rows => p.rows?.() ?? { title: '', heads: [], rows: [] }), first = () => Math.max(0, Math.floor(top() / high()) - SPARE), last = () => Math.min(table().rows.length, Math.ceil((top() + tall()) / high()) + SPARE);
  const indexes = createMemo(() => Array.from({ length: last() - first() }, (_, i) => first() + i)), columns = () => table().heads.map((h) => (h.as === 'text' ? 'minmax(80px,1.4fr)' : h.as === 'time' ? '164px' : h.as === 'name' ? 'minmax(104px,1fr)' : 'minmax(72px,1fr)')).join(' ');
  const title = (name: (id: string) => string) => { const { of, title: about } = table(); return of ? `${name(of)} ${about}` : about; };
  const copy = async () => { const text = toText(table(), at.simulated, '\t'); try { await navigator.clipboard.writeText(text); at.say(`Copied ${count(table().rows.length)} rows`); } catch { at.say('This page may not use the clipboard here'); } };
  const save = () => { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([toText(table(), at.simulated, ',')], { type: 'text/csv' })); link.download = fileName(title(called), at.simulated); link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); at.say(`Saved ${link.download}`); };
  return (
    <div class="face">
      <div class="facebar"><span>{count(table().rows.length)} rows</span><button class="tool words" onClick={() => void copy()}>Copy</button><Show when={alone}><button class="tool words" onClick={save}>Save a file</button></Show><button class="tool words" onClick={() => p.close()}>Back to the picture</button></div>
      <div class="sheet scroll" ref={scroll} role="table" aria-label={title(named)} aria-rowcount={table().rows.length + 1} tabindex="0" onScroll={() => setTop(scroll.scrollTop)}>
        <div class="heads" role="row" style={{ 'grid-template-columns': columns() }}><For each={table().heads}>{(h) => <span role="columnheader" data-as={h.as}>{h.name}</span>}</For></div>
        <Show when={table().rows.length} fallback={<p class="empty">Nothing to list yet.</p>}>
          <div role="rowgroup" style={{ height: `${table().rows.length * high()}px`, position: 'relative' }}>
            <For each={indexes()}>{(i) => <div class="row" role="row" aria-rowindex={i + 2} style={{ 'grid-template-columns': columns(), top: `${i * high()}px` }}><For each={table().heads}>{(h, j) => <span role="cell" data-as={h.as} classList={{ num: h.as !== 'text' && h.as !== 'name' }}>{written(table().rows[i]?.[j()] ?? '', h.as)}</span>}</For></div>}</For>
          </div>
        </Show>
      </div>
    </div>
  );
}
