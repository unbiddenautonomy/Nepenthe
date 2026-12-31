/**
 * The light in the wall by the title acts out the word being typed: play bounces, race runs, mix keeps a beat, tinker
 * flips switches, break things falls apart. It brightens near the pointer. wall.ts places it, one band or one on each side.
 */
import { all, root, still } from '../env.ts';
import { ink, night, page, type Frame, type Pen } from './shared.ts';

/** How bright, how tall (0 to 1), and where (-1 top, 1 bottom). */
type Slat = [bright: number, tall: number, where: number];
const noise = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
const near = (d: number, wide: number) => Math.exp((-d * d) / (wide * wide));
const ACTS: ((i: number, n: number, T: number) => Slat)[] = [
  (i, n, T) => { const p = (T * 0.62) % 2, x = 0.06 + 0.88 * (p < 1 ? p : 2 - p), d = Math.abs(i / (n - 1) - x) * n, b = Math.abs(Math.sin(T * 5.4)); return d < 3.2 ? [near(d, 2.2), 0.46, 1 - b * 1.9] : [0.1 + 0.35 * near(d, 9), 0.16, 1]; },
  (i, n, T) => { let a = 0.08; for (const [v, o, tail] of [[0.95, 0, 0.1], [1.25, -0.35, 0.07], [0.8, 0.4, 0.085]] as const) { const x = (((T * v + o) % 1.35) + 1.35) % 1.35 - 0.12, d = x - i / (n - 1); if (d >= 0) a = Math.max(a, Math.exp((-d / tail) * 1.6)); else if (d > -0.012) a = 1; } return [a, 1, 0]; },
  (i, _n, T) => { const k = Math.exp(-(T % 0.47) * 4.2), q = 0.5 + 0.5 * Math.sin(T * (3 + noise(i) * 5) + i * 1.9); return [0.34 + 0.6 * q, 0.14 + 0.86 * Math.min(1, k * (0.35 + 0.75 * noise(i >> 1)) + q * 0.34), 0]; },
  (i, _n, T) => { const on = (noise(i) + Math.floor(T * (0.7 + noise(i + 9) * 1.9) + noise(i + 40) * 3) * 0.5) % 1 > 0.5; return [on ? 0.95 : 0.3, 0.42, on ? -1 : 1]; },
  (i, _n, T) => { const d = T - (0.35 + noise(i) * 1.1); return d < 0 ? [d > -0.18 && Math.sin(T * 70 + i) > 0 ? 0.25 : 0.85, 1, 0] : [Math.max(0, 0.9 - d * 1.1), 1 - Math.min(0.7, d * 1.6), Math.min(3, d * d * 9)]; },
];
interface Band { canvas: HTMLCanvasElement; x: Pen; w: number; h: number; tall: boolean; slats: Slat[] }

export function light(hero: HTMLElement): Frame {
  let bands: Band[] = [], word = '', since = 0, hit: { t: number; x: number; y: number } | null = null;
  const draw: Frame = (dt, t) => {
    const now = root.dataset.word ?? '0';
    if (now !== word) { word = now; since = t; }
    const T = (t - since) / 1000, act = ACTS[Number(word) % ACTS.length]!, dark = night(), k = still ? 1 : Math.min(1, dt * 16);
    for (const { canvas, x, w, h, tall, slats } of bands) {
      const n = slats.length, r = canvas.getBoundingClientRect(), px = page.x - r.left, py = page.y - r.top, long = tall ? h : w, full = tall ? w : h;
      const along = tall ? h - py : px, off = tall ? Math.max(0, -px, px - w) : Math.max(0, -py, py - h), pull = page.pointer ? near(off, 170) : 0, pitch = (long - 3) / n;
      x.clearRect(0, 0, w, h);
      slats.forEach((q, i) => {
        const mid = 3 + (i + 0.5) * pitch - 1.5, to: Slat = still ? [0.25 + 0.45 * near(i - n / 2, n / 4), 1, 0] : act(i, n, T);
        let lit = to[0] + 0.75 * pull * near(mid - along, 46);
        if (hit) lit += near(Math.abs(mid - (tall ? r.bottom - hit.y : hit.x - r.left)) - (t - hit.t) * 0.55, 26) * Math.max(0, 1 - (t - hit.t) / 1100);
        q[0] += (Math.min(1, lit) - q[0]) * k; q[1] += (to[1] - q[1]) * k; q[2] += (to[2] - q[2]) * k;
        const size = Math.max(6, (full - 8) * q[1]), from = 4 + (full - 8 - size) * (0.5 + q[2] / 2), g = pitch - 3;
        const bar = (p: number, l: number, fill: string) => { x.fillStyle = fill; x.beginPath(); if (tall) x.roundRect(p, h - mid - g / 2, l, g, g / 2); else x.roundRect(mid - g / 2, p, g, l, g / 2); x.fill(); };
        bar(4, full - 8, ink('acc-base', dark ? 0.1 : 0.13)); bar(from, size, ink('acc-base', 0.12 + 0.74 * q[0]));
        if (q[0] > 0.62) bar(from, size, ink('l0', (q[0] - 0.62) * (dark ? 1.1 : 0.9)));
      });
    }
    if (hit && t - hit.t > 1200) hit = null;
  };
  /** The wall was drawn again, so its canvases are new. */
  const find = () => {
    bands = all<HTMLCanvasElement>('#lights canvas.act').map((canvas) => {
      const w = canvas.offsetWidth, h = canvas.offsetHeight, d = Math.min(devicePixelRatio || 1, 2), x = canvas.getContext('2d')!, tall = h > w;
      canvas.width = w * d; canvas.height = h * d; x.scale(d, d);
      return { canvas, x, w, h, tall, slats: Array.from({ length: Math.floor(((tall ? h : w) - 6) / 9) }, (): Slat => [0, 1, 0]) };
    });
    if (still) draw(0, 0);
  };
  hero.addEventListener('pointerdown', (e) => { hit = { t: performance.now(), x: e.clientX, y: e.clientY }; });
  addEventListener('wall', find);
  find();
  return draw;
}
