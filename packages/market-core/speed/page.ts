import { HOURS, openDay, RULESET } from '../src/index.ts';
import type { Ask, Told } from './worker.ts';

type Flat = Extract<Told, { type: 'flat' }>;
type Paced = Extract<Told, { type: 'paced' }>;
const BOOKS = 50;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const RUNS = [
  { speed: 1, ghost: false }, { speed: 1, ghost: true }, { speed: 60, ghost: false }, { speed: 60, ghost: true }, { speed: 120, ghost: false }, { speed: 120, ghost: true },
];

let worker: Worker | undefined, hear: (t: Told) => void = () => {};
let quotes: Float64Array = new Float64Array(BOOKS * 6), shown = quotes, frames: number[] = [];

const ask = <T extends Told['type']>(type: T, a: Ask) => new Promise<Extract<Told, { type: T }>>((done, fail) => {
  if (!worker) {
    worker = new Worker('worker.js');
    worker.onmessage = (e: MessageEvent<Told>) => { if (e.data.type === 'frame') quotes = e.data.quotes; else hear(e.data); };
  }
  worker.onerror = () => fail(new Error('The market could not start on this device'));
  hear = (t) => { if (t.type === type) done(t as Extract<Told, { type: T }>); };
  worker.postMessage(a);
});

const canvas = $<HTMLCanvasElement>('board'), pen = canvas.getContext('2d')!;
let last = 0;
/** Fifty rows of figures, all drawn again on every frame. That is more than the real watchlist will do. */
function paint(now: number): void {
  if (last) frames.push(now - last);
  last = now;
  const ratio = devicePixelRatio, wide = canvas.clientWidth, columns = wide > 620 ? 4 : 2, rows = Math.ceil(BOOKS / columns), high = rows * 20;
  if (canvas.width !== Math.round(wide * ratio)) { canvas.width = Math.round(wide * ratio); canvas.height = high * ratio; canvas.style.height = `${high}px`; }
  const style = getComputedStyle(document.documentElement), fg = style.getPropertyValue('--fg'), up = style.getPropertyValue('--up'), down = style.getPropertyValue('--down');
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  pen.clearRect(0, 0, wide, high);
  pen.font = '12px "JetBrains Mono", ui-monospace, monospace';
  for (let i = 0; i < BOOKS; i++) {
    const x = Math.floor(i / rows) * wide / columns, y = i % rows * 20 + 14, px = quotes[i * 6]!, was = shown[i * 6]!;
    pen.fillStyle = fg;
    pen.textAlign = 'left';
    pen.fillText(`Book ${i + 1}`, x + 2, y);
    pen.fillStyle = px > was ? up : px < was ? down : fg;
    pen.textAlign = 'right';
    pen.fillText((px / 100).toFixed(2), x + wide / columns - 14, y);
  }
  shown = quotes;
  requestAnimationFrame(paint);
}
requestAnimationFrame(paint);

function row(name: string, value: string, note: string, ok?: boolean): void {
  const tr = document.createElement('tr');
  for (const text of [name, value, note]) tr.append(Object.assign(document.createElement('td'), { textContent: text }));
  if (ok !== undefined) tr.dataset.ok = String(ok);
  $('rows').append(tr);
}

export interface Result { flat: Flat; runs: (Paced & { speed: number; ghost: boolean; fps: number; slowFrame: number })[] }

/** Times the market flat out, then at each speed. `quick` shortens every part, for a script. */
async function run(quick = false): Promise<Result> {
  $('rows').replaceChildren();
  $('state').textContent = 'Running flat out';
  const flat = await ask('flat', { type: 'flat', ticks: quick ? 1500 : 3000 }), runs: Result['runs'] = [];
  row('One market second', `${flat.perTick.toFixed(2)} ms`, `Slowest in a hundred ${flat.slow.toFixed(2)} ms. ${Math.round(flat.trades)} trades a second`);
  row('A whole day, flat out', `${(flat.perTick * 24.3).toFixed(0)} s`, '24,300 market seconds');
  for (const r of RUNS) {
    $('state').textContent = `Running at ${r.speed}×${r.ghost ? ' with the ghost' : ''}`;
    frames = [];
    const paced = await ask('paced', { type: 'paced', ...r, seconds: quick ? 3 : r.speed === 1 ? 3 : 7 });
    const settled = [...frames.slice(5)].sort((a, b) => a - b), mean = settled.reduce((a, b) => a + b, 0) / settled.length, slowFrame = settled[Math.floor(settled.length * 0.99)]!;
    runs.push({ ...paced, ...r, fps: 1000 / mean, slowFrame });
    row(`${r.speed}×${r.ghost ? ' with the ghost' : ''}`, `${Math.round(paced.busy * 100)}% of a core`,
      `${Math.round(1000 / mean)} frames a second${paced.late ? `, fell behind ${paced.late} times` : ''}`, paced.busy < 0.5 && !paced.late);
  }
  $('state').textContent = 'Done';
  return { flat, runs };
}

const summary = ({ flat, runs }: Result): string => [
  `Desk speed: ${flat.perTick.toFixed(2)} ms a market second (slow ${flat.slow.toFixed(2)}), ${flat.books} books, ${flat.traders} traders`,
  ...runs.map((r) => `${r.speed}x${r.ghost ? ' + ghost' : ''}: ${Math.round(r.busy * 100)}% busy, ${Math.round(r.fps)} fps, slow frame ${r.slowFrame.toFixed(0)} ms${r.late ? `, late ${r.late}` : ''}`),
  `${navigator.hardwareConcurrency} cores, ${screen.width}x${screen.height} at ${devicePixelRatio}, ${navigator.userAgent}`,
].join('\n');

$('go').onclick = async () => {
  const go = $<HTMLButtonElement>('go');
  go.disabled = true;
  try {
    const text = summary(await run());
    $('text').textContent = text;
    $('after').hidden = false;
    $('copy').onclick = () => { navigator.clipboard.writeText(text).then(() => { $('copy').textContent = 'Copied'; }, () => getSelection()?.selectAllChildren($('text'))); };
  } catch (e) { $('state').textContent = e instanceof Error ? e.message : String(e); }
  go.disabled = false;
  go.textContent = 'Run it again';
};

/** For the script: the page's own run, and one on this thread, where a browser can be told to go slower. */
Object.assign(globalThis, {
  speed: {
    run,
    here(ticks: number) {
      const m = openDay({ ruleset: RULESET, seed: 'speed', date: '2026-12-24', wire: 'busy' });
      m.step(HOURS.opens + ticks);
      const t = performance.now();
      m.step(ticks);
      return (performance.now() - t) / ticks;
    },
  },
});
