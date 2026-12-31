/** What every gadget shares: how the page is being scrolled, where the pointer is, the theme's colours for a canvas, and a sharp canvas. */
import { covered, root } from '../env.ts';

export type Pen = CanvasRenderingContext2D;
/** Draws one frame. `dt` is in seconds, and 0 asks for a picture that stands still. `t` is in milliseconds. */
export type Frame = (dt: number, t: number) => void;

export const TAU = Math.PI * 2;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** `speed` and `drift` are px a second, without and with a direction. `step` is what was scrolled since the last frame. */
export const page = { speed: 0, drift: 0, step: 0, best: 0, total: 0, x: innerWidth / 2, y: innerHeight / 2, pointer: false };
let fresh = 0, begun = false, last = scrollY, at = performance.now();
for (const kind of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(kind, () => { begun = true; }, { once: true, passive: true, capture: true });
addEventListener('scroll', () => {
  const now = performance.now(), by = scrollY - last, ms = Math.max(8, now - at);
  last = scrollY; at = now;
  // A reload finding its place, or a jump to a section, is not a scroll.
  if (!begun || covered() || Math.abs(by) > innerHeight * 1.4) return;
  fresh += by; page.total += Math.abs(by);
  if (ms > 140) return;
  const v = (by / ms) * 1000;
  page.drift += (v - page.drift) * 0.35; page.speed += (Math.abs(v) - page.speed) * 0.35; page.best = Math.max(page.best, page.speed);
}, { passive: true });
addEventListener('pointermove', (e) => { page.x = e.clientX; page.y = e.clientY; page.pointer = true; }, { passive: true });
/** Once a frame, before the gadgets draw. */
export function tick(dt: number) { page.step = fresh; fresh = 0; const k = Math.exp(-dt * 5); page.speed *= k; page.drift *= k; }

const probe = document.createElement('i');
probe.hidden = true;
document.body.append(probe);
let known: Record<string, number[]> = {};
/** The theme changed, so the colours are looked up again. */
export const forget = () => { known = {}; };
function look(name: string) {
  probe.style.color = `var(--${name})`;
  const s = getComputedStyle(probe).color, n = s.match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number).slice(0, 3);
  return s.startsWith('color(') ? n.map((v) => Math.round(v * 255)) : n;
}
/** A colour of the theme by its name in tokens.css, as faint as asked. */
export const ink = (name: string, alpha = 1) => { const [r, g, b] = (known[name] ??= look(name)); return `rgba(${r},${g},${b},${alpha})`; };
export const night = () => root.dataset.theme !== 'light';

export interface Sheet { canvas: HTMLCanvasElement; pen: Pen; w: number; h: number }
/** A canvas that fills its box and stays sharp. */
export function sheet(box: HTMLElement, sized?: (s: Sheet) => void): Sheet {
  const canvas = document.createElement('canvas'), s: Sheet = { canvas, pen: canvas.getContext('2d')!, w: 0, h: 0 };
  canvas.setAttribute('aria-hidden', 'true');
  box.prepend(canvas);
  const fit = () => {
    const w = box.clientWidth, h = box.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
    if (!w || (w === s.w && h === s.h)) return;
    s.w = w; s.h = h; canvas.width = w * d; canvas.height = h * d;
    s.pen.setTransform(d, 0, 0, d, 0, 0);
    sized?.(s);
  };
  fit();
  new ResizeObserver(fit).observe(box);
  return s;
}
/** Where a pointer is on an element. */
export const local = (e: PointerEvent, el: Element) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
export function dot(x: Pen, X: number, Y: number, r: number, fill: string) { x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fillStyle = fill; x.fill(); }
