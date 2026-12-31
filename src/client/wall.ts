/** The wall, drawn from the page's own layout: a plain panel behind each section, room for the gadget where two sections
 *  meet, and columns of small panels with lights, ports and vents in the margins and beside the name. */
import { all, covered, one, root, still } from './env.ts';

const GAP = 3; // the seam between panels
const main = one('main')!, wall = one<SVGSVGElement>('#wall'), lights = one('#lights');
let drawn = '';
let lamps: HTMLElement[] = [];
const wake = new IntersectionObserver((list) => { for (const e of list) { e.target.classList.toggle('on', e.isIntersecting); if (!e.isIntersecting) e.target.classList.remove('near'); } }, { rootMargin: '-7% 0px' });

/** The same numbers every time, so the wall never changes between visits. */
function seeded(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const f = (n: number) => Math.round(n * 10) / 10;
/** How wide the words themselves are, not their box. */
const inkWidth = (e: Element) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; };
/** How wide the typed line gets with its longest word. */
function typedWidth() {
  const ty = one('.ty'), line = one('.build');
  if (!ty || !line) return 0;
  const was = ty.textContent, most = Math.max(...ty.dataset.words!.split('|').map((w) => { ty.textContent = w; return inkWidth(line); }));
  ty.textContent = was;
  return most;
}

function build() {
  const sections = all('main>section').filter((s) => s.offsetHeight), column0 = one('main .wrap');
  if (!wall || !lights || !column0 || !sections.length || covered()) return;
  const W = root.clientWidth, H = document.body.offsetHeight, wrap = column0.getBoundingClientRect(), key = `${W}x${H}x${sections.length}`;
  if (key === drawn) return;
  drawn = key;
  const rnd = seeded(11), shapes: string[] = [], lit: string[] = [];
  let quiet = false;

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
    if (!quiet && w >= 58 && h >= 190 && (k % 3 === 1 || r < 0.18)) {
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
  main.style.setProperty('--gw', `${wide}px`);
  let y = -20;
  sections.forEach((s, i) => {
    const last = i === sections.length - 1, gap = s.nextElementSibling?.classList.contains('gap') ? s.nextElementSibling.getBoundingClientRect() : null;
    const end = last ? H + 20 : Math.round((gap?.top ?? s.getBoundingClientRect().bottom) + scrollY);
    panel(left, y, wide, end - y - GAP, 22);
    if (i) { screw(left + 16, y + 16); screw(right - 16, y + 16); }
    if (last) return;
    screw(left + 16, end - GAP - 16); screw(right - 16, end - GAP - 16);
    y = gap ? Math.round(gap.bottom + scrollY) + GAP : end;
  });

  const hero = one('.hero'), jump = one('#jump');
  if (hero && jump) {
    // The columns keep clear of the widest line of the title block. Where there is no room for them, one band sits above it.
    const end = Math.round(hero.getBoundingClientRect().bottom + scrollY), half = Math.max(jump.offsetWidth / 2 + 54, ...all('.kicker,.name', hero).map((e) => inkWidth(e) / 2 + 34), typedWidth() / 2 + 34, 330), slim = W / 2 - half - (left + 16) < 84;
    if (hero.classList.contains('slim') !== slim) { hero.classList.toggle('slim', slim); drawn = ''; build(); return; }
    /** The light that acts out the typed word. src/client/gadgets/light.ts draws in it. */
    const stage = (x: number, y: number, w: number, h: number) => {
      shapes.push(`<rect class="p" x="${f(x - 7)}" y="${f(y - 7)}" width="${f(w + 14)}" height="${f(h + 14)}" rx="17"/>`);
      lit.push(`<canvas class="act" style="left:${f(x)}px;top:${f(y)}px;width:${f(w)}px;height:${f(h)}px"></canvas>`);
    };
    if (!slim) {
      const tall = Math.round(Math.max(230, Math.min(330, (end - 106) * 0.56)));
      quiet = true; // no plain lamps here, so nothing beside the title is louder than the name
      for (const [a, b] of [[left + 16, W / 2 - half], [W / 2 + half, right - 16]] as const) {
        const w = b - a, c = a + w / 2;
        panel(a, 84, w, tall - GAP, 16, 'flat'); stage(c - 19, 104, 38, tall - 104);
        port(c, 84 + tall - 42, 9); led(c + (w > 120 ? 34 : 0), 84 + tall - (w > 120 ? 42 : 16));
        column(a, b, 84 + tall, end - 22, 'flat');
      }
      quiet = false;
    } else {
      const x = left + 14, w = wide - 28, lw = Math.round(w * (w < 420 ? 0.7 : 0.76)), px = x + lw + GAP + (w - lw - GAP) / 2;
      panel(x, 84, lw, 58, 16, 'flat'); stage(x + 14, 98, lw - 28, 30);
      panel(x + lw + GAP, 84, w - lw - GAP, 58, 16, 'flat'); port(px - 11, 113, 9); led(px + 17, 113);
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
  lights.innerHTML = lit.join('');
  dispatchEvent(new Event('wall'));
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
