/**
 * The portal. A link to a project rushes the page toward that project's window, and the project's own page opens out
 * of it. Going back runs it the other way. Nothing fades: pages are solid circles that grow or close.
 *
 * The project page is fetched from its own address and laid over this one, and the address changes with it. When
 * anything fails, the link is followed as an ordinary link. On a project's own address only "next" and "previous" run here.
 */
import { all, one, root, settle, still } from './env.ts';
import { dress } from './look.ts';
import { rush } from './rings.ts';
import { redraw } from './wall.ts';
import { closeStage, stageOn } from './stage.ts';

type Sheet = { title: string; node: HTMLElement };
const idOf = (path: string) => path.match(/\/p\/([a-z0-9-]+)(?:\.html)?$/)?.[1] ?? null;
/** False when the browser will not have the new address, as inside some frames. The page then opens without one. */
let addressed = true;
function readdress(how: 'push' | 'replace', path: string) {
  try { history[`${how}State`]({ over: !!over }, '', path); addressed = true; } catch { addressed = false; }
}
const rest = async () => { while (busy) await new Promise((r) => setTimeout(r, 60)); };
const leave = () => { if (addressed) history.back(); else void rest().then(close); };
const sheets = new Map<string, Promise<Sheet>>();
/** Fetches a project's page before it is asked for. */
export function prefetch(path: string): Promise<Sheet> {
  let p = sheets.get(path);
  if (!p) {
    p = fetch(path).then(async (r) => {
      const doc = r.ok ? new DOMParser().parseFromString(await r.text(), 'text/html') : null;
      const node = doc?.querySelector<HTMLElement>('[data-detail]');
      if (!node) throw new Error(`${path} has no project on it`);
      return { title: doc!.title, node };
    });
    sheets.set(path, p);
    p.catch(() => sheets.delete(path));
  }
  return p;
}

const over = one('#detail'), main = one('main')!, room = one('.room'), top = one('.top'), foot = one('footer');
const home = { path: location.pathname, title: document.title };
let shown: string | null = over ? null : idOf(location.pathname);
let busy = false;
let from: HTMLElement | null = null;
/** The link a project was opened from, when its own window was out of sight: an icon on the belt, or an answer on the glass. */
let source: { id: string; el: HTMLElement } | null = null;
let height = 0;
const holder = () => over ?? main;
const middle = (r: DOMRect) => [r.left + r.width / 2, r.top + r.height / 2] as const;
const time = (a: Animation) => a.finished.then(() => {}, () => {});

function put(sheet: Sheet, path: string) {
  const node = document.importNode(sheet.node, true);
  holder().replaceChildren(node);
  shown = idOf(path);
  document.title = sheet.title;
  over?.setAttribute('aria-label', one('h1', node)!.textContent!);
  if (over && home.path !== '/') one('[data-home] span', node)!.textContent = 'Back';
  dress(node);
  settle(one('h1', node));
  const v = one<HTMLVideoElement>('video', node);
  if (v && !still) { v.src = v.dataset.src!; v.play().catch(() => {}); }
}

/** The page and the wall grow from, or shrink to, this point. */
function aim(x: number, y: number) {
  for (const e of [main, room]) if (e) { const r = e.getBoundingClientRect(); e.style.transformOrigin = `${x - r.left}px ${y - r.top}px`; }
}
/** The project page as a point in its window, and as the whole screen. */
function iris(r: DOMRect): Keyframe[] {
  const k = r.width / innerWidth, [x, y] = middle(r);
  return [
    { transform: `translate(${x - (k * innerWidth) / 2}px,${y - (k * innerHeight) / 2}px) scale(${k})`, clipPath: 'circle(0px at 50% 50%)' },
    { transform: 'none', clipPath: `circle(${Math.hypot(innerWidth, innerHeight) / 2}px at 50% 50%)` },
  ];
}
const inert = (on: boolean) => { for (const e of [main, top, foot]) if (e) e.inert = on; };
const windowOf = (id: string | null) => { const box = one(`[data-from="${id}"]`); return box ? (one('.win', box) ?? box) : null; };
const visible = (r: DOMRect) => r.width > 0 && r.bottom > 60 && r.top < innerHeight - 20 && r.right > 0 && r.left < innerWidth;

async function open(path: string, push: boolean, link?: HTMLElement) {
  if (busy || !over) return;
  busy = true;
  let sheet: Sheet;
  try { sheet = await prefetch(path); } catch { location.href = path; return; }
  from = document.activeElement as HTMLElement | null;
  const win = windowOf(idOf(path));
  let r = win?.getBoundingClientRect();
  source = null;
  if (link && (!r || !visible(r))) { const el = one('.ico', link) ?? link; r = el.getBoundingClientRect(); source = { id: idOf(path)!, el }; }
  if (!r || !visible(r)) r = new DOMRect(innerWidth / 2 - 160, innerHeight / 2 - 100, 320, 200);
  const [x, y] = middle(r);
  aim(x, y);
  // The page underneath keeps its place. The browser would otherwise put back an older one.
  height = scrollY;
  history.scrollRestoration = 'manual';
  if (push) readdress('push', path);
  put(sheet, path);
  for (const v of all<HTMLVideoElement>('video', main)) v.pause();
  rush(x, y, false);
  root.classList.add('open');
  inert(true);
  over.scrollTop = 0;
  one('[data-home]', over)!.focus({ preventScroll: true });
  if (!still) await time(over.animate(iris(r), { duration: 900, delay: 380, fill: 'backwards', easing: 'cubic-bezier(.35,0,.15,1)' }));
  busy = false;
}

async function close() {
  if (!over || !shown || busy) return;
  busy = true;
  closeStage();
  const id = shown;
  shown = null;
  document.title = home.title;
  one<HTMLVideoElement>('video', over)?.pause();
  over.scrollTop = 0;
  root.classList.add('closing');
  root.classList.remove('open');
  inert(false);
  scrollTo({ top: height, behavior: 'instant' });
  document.dispatchEvent(new CustomEvent('portal-aim', { detail: id }));
  const back = source?.id === id && source.el.isConnected && visible(source.el.getBoundingClientRect()) ? source.el : null, win = back ?? windowOf(id);
  if (win && !visible(win.getBoundingClientRect())) win.scrollIntoView({ block: 'center', behavior: 'instant' });
  if (!still) {
    const r = win?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2 - 160, innerHeight / 2 - 100, 320, 200);
    const [x, y] = middle(r), timing = { duration: 950, easing: 'cubic-bezier(.5,0,.15,1)' };
    aim(x, y);
    rush(x, y, true);
    for (const e of [main, room]) e?.animate([{ transform: 'scale(3)' }, { transform: 'none' }], timing);
    await time(over.animate(iris(r).reverse(), timing));
  }
  root.classList.remove('closing');
  over.replaceChildren();
  history.scrollRestoration = 'auto';
  busy = false;
  (from?.isConnected ? from : null)?.focus({ preventScroll: true });
  document.dispatchEvent(new CustomEvent('portal-closed'));
  redraw();
}

/** Next dives further in, previous pulls back out. The page closes and opens again around its window. */
async function swap(path: string, dir: number, note: 'push' | 'replace' | 'none') {
  if (busy) return;
  busy = true;
  closeStage();
  let sheet: Sheet;
  try { sheet = await prefetch(path); } catch { location.href = path; return; }
  const say = () => {
    if (note !== 'none') readdress(note, path);
    put(sheet, path);
    (over ?? root).scrollTop = 0;
    one('[data-home]', holder())!.focus({ preventScroll: true });
  };
  if (still) { say(); busy = false; return; }
  const [x, y] = middle(one('.win', holder())!.getBoundingClientRect());
  const act = async (away: boolean) => {
    const box = one('.dwrap', holder())!, q = box.getBoundingClientRect(), at = `${x - q.left}px ${y - q.top}px`, big = Math.hypot(q.width, q.height);
    box.style.transformOrigin = at;
    const whole = { transform: 'none', clipPath: `circle(${big}px at ${at})` };
    const point = { transform: `scale(${dir > 0 === away ? 1.5 : 0.7})`, clipPath: `circle(0px at ${at})` };
    await time(box.animate(away ? [whole, point] : [point, whole], away ? { duration: 420, easing: 'cubic-bezier(.4,0,.7,.6)', fill: 'forwards' } : { duration: 760, easing: 'cubic-bezier(.3,.1,.2,1)' }));
  };
  rush(x, y, dir < 0);
  await act(true);
  say();
  await act(false);
  busy = false;
}

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element).closest('a');
  if (!a || a.target || a.origin !== location.origin) return;
  if (over && a.hasAttribute('data-home')) { e.preventDefault(); leave(); return; }
  if (!idOf(a.pathname)) return;
  if (busy) { e.preventDefault(); return; }
  if (shown) { e.preventDefault(); void swap(a.pathname, Number(a.dataset.dir ?? 1), over ? 'replace' : 'push'); }
  else if (over) { e.preventDefault(); void open(a.pathname, true, a); }
});
for (const kind of ['pointerover', 'focusin'] as const) document.addEventListener(kind, (e) => {
  const a = (e.target as Element).closest?.('a');
  if (a && a.origin === location.origin && idOf(a.pathname)) void prefetch(a.pathname).catch(() => {});
}, { passive: true });
/** Makes the page agree with the address. Runs again after an animation that was in the way. */
async function follow(): Promise<void> {
  await rest();
  const id = idOf(location.pathname);
  if (id === shown) return;
  if (!over) { if (id) await swap(location.pathname, 1, 'none'); else location.reload(); }
  else if (!id) await close();
  else if (shown) await swap(location.pathname, 1, 'none');
  else await open(location.pathname, false);
}
addEventListener('popstate', () => void follow());
addEventListener('keydown', (e) => {
  if (!shown || stageOn() || (e.target as Element).closest?.('input,textarea,select,.chat')) return;
  if (e.key === 'Escape' && over) leave();
  const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (dir) one(`[data-dir="${dir}"]`, holder())?.click();
});
// A project's own address: its recording starts, and a link to "#back" turns the page over.
if (!over && shown) {
  const v = one<HTMLVideoElement>('video', main);
  if (v && !still) { v.src = v.dataset.src!; v.play().catch(() => {}); }
}
const turn = () => { if (location.hash === '#back') { const b = one<HTMLInputElement>('#back'); if (b) b.checked = true; } };
addEventListener('hashchange', turn);
turn();
