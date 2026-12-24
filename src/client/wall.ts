/** The wall, drawn from the page's own layout: a plain panel behind each section, a glass divider where two sections
 *  meet, and columns of small panels with lights, ports and vents in the margins and beside the name. */
import { all, covered, one, root, still } from './env.ts';
import { divider, wire } from './instruments.ts';

const GAP = 3, HALF = 50; // the seam between panels, and half the space a divider takes
const wall = one<SVGSVGElement>('#wall'), lights = one('#lights');
let drawn = '';
let lamps: HTMLElement[] = [];
const wake = new IntersectionObserver((list) => { for (const e of list) { e.target.classList.toggle('on', e.isIntersecting); if (!e.isIntersecting) e.target.classList.remove('near'); } }, { rootMargin: '-7% 0px' });

/** The same numbers every time, so the wall never changes between visits. */
function seeded(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const f = (n: number) => Math.round(n * 10) / 10;

function build() {
  const sections = all('main>section').filter((s) => s.offsetHeight), column0 = one('main .wrap');
  if (!wall || !lights || !column0 || !sections.length || covered()) return;
  const W = root.clientWidth, H = document.body.offsetHeight, wrap = column0.getBoundingClientRect(), key = `${W}x${H}x${sections.length}`;
  if (key === drawn) return;
  drawn = key;
  const rnd = seeded(11), shapes: string[] = [], lit: string[] = [], glass: string[] = [];

  const panel = (x: number, y: number, w: number, h: number, r = 14, kind = '') => {
    if (w < 10 || h < 10) return;
    r = Math.min(r, w / 2, h / 2);
    shapes.push(`<rect class="p ${kind}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(r)}"/><rect class="hl" x="${f(x + 1.5)}" y="${f(y + 1.5)}" width="${f(w - 3)}" height="${f(h - 3)}" rx="${f(Math.max(0, r - 1.5))}"/>`);
  };
  const led = (x: number, y: number) => lit.push(`<i class="led" style="left:${f(x - 3)}px;top:${f(y - 3)}px;--d:-${f(rnd() * 6)}s;--t:${f(3 + rnd() * 4)}s"></i>`);
  const port = (x: number, y: number, r = 11) => shapes.push(`<circle class="p" cx="${f(x)}" cy="${f(y)}" r="${r + 6}"/><circle class="q" cx="${f(x)}" cy="${f(y)}" r="${r}"/><circle class="hl" cx="${f(x)}" cy="${f(y)}" r="${r - 4.5}"/>`);
  const vent = (x: number, y: number, w: number) => { for (let k = 0; k < 3; k++) shapes.push(`<rect class="v" x="${f(x)}" y="${f(y + k * 8)}" width="${f(w)}" height="3" rx="1.5"/>`); };
  const screw = (x: number, y: number) => shapes.push(`<circle class="q" cx="${f(x)}" cy="${f(y)}" r="2.6"/>`);
  const lamp = (x: number, y: number, w: number, h: number) => {
    const r = Math.min(18, (Math.min(w, h) + 14) / 2);
    shapes.push(`<rect class="p" x="${f(x - 7)}" y="${f(y - 7)}" width="${f(w + 14)}" height="${f(h + 14)}" rx="${f(r)}"/>`);
    lit.push(`<i class="lw" style="left:${f(x)}px;top:${f(y)}px;width:${f(w)}px;height:${f(h)}px;border-radius:${f(Math.max(4, r - 7))}px;--d:-${f(rnd() * 7)}s;--t:${f(5 + rnd() * 4)}s"></i>`);
  };
  const strip = (x: number, y: number, h: number) => lit.push(`<i class="ls" style="left:${f(x)}px;top:${f(y)}px;height:${f(h)}px;--h:${f(h)}px;--d:-${f(rnd() * 6)}s;--t:${f(3.5 + rnd() * 3)}s"></i>`);

  /** What a small panel carries: a light window, light strips, ports, or an inset. */
  const fit = (x: number, y: number, w: number, h: number, k: number) => {
    const r = rnd(), cx = x + w / 2;
    let full = false;
    if (w >= 58 && h >= 190 && (k % 3 === 1 || r < 0.18)) {
      const lw = Math.max(28, Math.min(62, w * 0.3)), lh = Math.min(200, h - 100);
      lamp(cx - lw / 2, y + 32, lw, lh);
      if (h - lh > 124) { port(cx, y + lh + 80, 10); led(cx, y + lh + 108); full = h - lh < 176; }
    } else if (h >= 170 && r < 0.5) {
      const n = w >= 64 ? 2 : 1;
      for (let i = 0; i < n; i++) strip(cx - 2.5 + (i - (n - 1) / 2) * 18, y + 30 + i * 34, h - 78 - i * 34);
    } else if (w >= 52 && r < 0.78) {
      port(cx, y + 42); led(cx, y + 72);
      if (h > 210) { port(cx, y + h - 48); full = w < 150; }
    } else if (w >= 72 && h >= 150) {
      panel(x + 11, y + 11, w - 22, h - 22, 10, 'flat'); screw(x + 24, y + 24); screw(x + w - 24, y + h - 24); full = true;
    }
    if (!full && w >= 84 && h >= 150 && rnd() < 0.55) vent(x + w - 52, y + h - 36, 34);
  };
  const column = (x0: number, x1: number, y0: number, y1: number, kind = '') => {
    const w = x1 - x0;
    if (w < 22) return;
    let y = y0, k = (rnd() * 3) | 0;
    while (y < y1 - 30) {
      let h = Math.round(170 + rnd() * 290);
      if (y1 - (y + h) < 130) h = y1 - y;
      panel(x0, y, w, h - GAP, w < 50 ? 8 : 16, kind);
      if (w >= 34) fit(x0, y, w, h - GAP, k++);
      y += h;
    }
  };

  let left = Math.round(wrap.left - 34), right = Math.round(wrap.right + 34);
  const sides = left >= 26;
  if (!sides) { left = GAP; right = W - GAP; }
  const wide = right - left;
  const bottom = (s: HTMLElement) => Math.round(s.getBoundingClientRect().bottom + scrollY) - HALF;
  let y = -20;
  sections.forEach((s, i) => {
    const last = i === sections.length - 1, end = last ? H + 20 : bottom(s);
    panel(left, y, wide, end - y - GAP, 22);
    if (i) { screw(left + 16, y + 16); screw(right - 16, y + 16); }
    if (last) return;
    screw(left + 16, end - GAP - 16); screw(right - 16, end - GAP - 16);
    glass.push(divider(i, left, end, wide, 2 * HALF - GAP));
    y = end + 2 * HALF;
  });

  const jump = one('#jump');
  if (jump) {
    const end = bottom(sections[0]!), half = Math.max(jump.offsetWidth / 2 + 54, 330);
    if (W / 2 - half - (left + 16) >= 84) { column(left + 16, W / 2 - half, 84, end - 22, 'flat'); column(W / 2 + half, right - 16, 84, end - 22, 'flat'); }
    else {
      const x = left + 14, w = wide - 28, lw = Math.round(w * 0.62), px = x + lw + GAP + (w - lw - GAP) / 2;
      panel(x, 84, lw, 70, 16, 'flat'); lamp(x + 15, 99, lw - 30, 40);
      panel(x + lw + GAP, 84, w - lw - GAP, 70, 16, 'flat'); port(px - 12, 119); led(px + 18, 119);
      vent(right - 64, end - 56, 34);
    }
  }
  if (sides) {
    const zone = (a: number, b: number, inward: boolean) => {
      let rest = b - a, at = 0;
      while (rest >= 22) {
        const w = rest < 190 ? rest + 18 : Math.round(86 + rnd() * 64), x0 = inward ? b - at - w : a + at;
        column(x0, x0 + w, -20 - rnd() * 120, H + 20);
        const gap = rnd() < 0.45 ? 12 : GAP;
        at += w + gap; rest -= w + gap;
      }
    };
    zone(0, left - GAP, true);
    zone(right + GAP, W, false);
  }

  wall.setAttribute('width', String(W));
  wall.setAttribute('height', String(H));
  wall.innerHTML = shapes.join('');
  lights.innerHTML = glass.join('') + lit.join('');
  wire();
  wake.disconnect();
  lamps = all('.lw,.ls', lights);
  for (const l of lamps) if (still) l.classList.add('on'); else wake.observe(l);
}

let timer = 0;
/** Redraws shortly after the layout has changed. */
export const redraw = () => { clearTimeout(timer); timer = window.setTimeout(build, 160); };
if (wall) {
  build();
  addEventListener('resize', redraw);
  addEventListener('load', redraw);
  void document.fonts.ready.then(redraw);
  new ResizeObserver(redraw).observe(document.body);
  // A light window glows harder when the pointer comes near it.
  let waiting = 0;
  addEventListener('pointermove', (e) => {
    if (waiting || e.pointerType === 'touch') return;
    waiting = requestAnimationFrame(() => {
      waiting = 0;
      for (const l of lamps) {
        if (!l.classList.contains('on') || !l.classList.contains('lw')) continue;
        const r = l.getBoundingClientRect(), dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
        l.classList.toggle('near', dx * dx + dy * dy < 150 * 150);
      }
    });
  }, { passive: true });
}
