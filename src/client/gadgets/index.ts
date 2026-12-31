/** Brings the gadgets to life. Each one runs only while it is on screen, and stands still when motion is unwanted. */
import { all, covered, one, root, still } from '../env.ts';
import { arm } from './arm.ts';
import { belt } from './belt.ts';
import { dash } from './dash.ts';
import { glass } from './glass.ts';
import { light } from './light.ts';
import { forget, tick, type Frame } from './shared.ts';
import { tube } from './tube.ts';

const MAKE: Record<string, (el: HTMLElement) => Frame> = { tube, dash, ink: glass, belt, arm };
interface Gadget { el: HTMLElement; on: boolean; draw: Frame }
const gadgets: Gadget[] = all('.gap').map((el) => ({ el, on: false, draw: MAKE[el.dataset.gadget!]!(el) }));
const hero = one('#hero');
if (hero) gadgets.push({ el: hero, on: false, draw: light(hero) });

let running = false, last = 0;
function step(t: number) {
  const list = gadgets.filter((g) => g.on);
  if (!list.length) { running = false; return; }
  requestAnimationFrame(step);
  const dt = Math.min(0.04, Math.max(0.001, (t - last) / 1000));
  last = t;
  if (covered() || document.hidden) return;
  tick(dt);
  for (const g of list) g.draw(dt, t);
}
const seen = new IntersectionObserver((list) => {
  for (const e of list) {
    const g = gadgets.find((x) => x.el === e.target)!;
    g.on = e.isIntersecting;
    g.el.classList.toggle('live', g.on && !still);
    if (g.on && still) g.draw(0, 0);
  }
  if (!still && !running && gadgets.some((g) => g.on)) { running = true; last = performance.now(); requestAnimationFrame(step); }
});
for (const g of gadgets) seen.observe(g.el);
new MutationObserver(() => { forget(); for (const g of gadgets) if (still || !g.on) g.draw(0, performance.now()); }).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
// Standing still, the tape is moved on when a scroll has ended.
if (still) {
  let wait = 0;
  addEventListener('scroll', () => { clearTimeout(wait); wait = window.setTimeout(() => { for (const g of gadgets) if (g.on && g.el.dataset.gadget === 'dash') g.draw(0, 0); }, 120); }, { passive: true });
}
