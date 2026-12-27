/** The rush of a portal: rings on one canvas in front of the page, streaks of light on one behind it. */
import { accent, one, still } from './env.ts';

const front = one<HTMLCanvasElement>('#warp')!, behind = one<HTMLCanvasElement>('#sky');
const RINGS = 8;
let run = 0;
const streaks = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random(), near: 0.3 + Math.random() * 0.7 }));
function size(c: HTMLCanvasElement, limit: number) { const d = Math.min(devicePixelRatio || 1, limit); c.width = innerWidth * d; c.height = innerHeight * d; return d; }

/** `back`: rings rush inward to the point instead of out past the visitor. */
export function rush(x: number, y: number, back: boolean) {
  if (still) return;
  const mine = ++run, start = performance.now(), colour = accent();
  const g = front.getContext('2d')!, d = size(front, 1.5), gap = back ? 50 : 80, time = back ? 950 : 1100;
  const s = behind?.getContext('2d'), ds = behind ? size(behind, 2) : 1;
  g.strokeStyle = colour;
  if (s) { s.strokeStyle = colour; s.lineCap = 'round'; }
  const draw = (t: number) => {
    if (mine !== run) return;
    g.clearRect(0, 0, front.width, front.height);
    if (s) {
      s.clearRect(0, 0, behind!.width, behind!.height);
      const q = Math.max(0, (t - start) / 1200), pull = q < 1 ? Math.sin(Math.PI * q) * (back ? -1 : 1) * 0.6 : 0;
      if (pull) for (const k of streaks) {
        const px = k.x * behind!.width, py = k.y * behind!.height, m = pull * k.near;
        s.globalAlpha = 0.2 + 0.5 * k.near; s.lineWidth = (1 + k.near * 2.2) * ds;
        s.beginPath(); s.moveTo(px, py); s.lineTo(px + (px - x * ds) * m, py + (py - y * ds) * m); s.stroke();
      }
    }
    if (t - start > time + gap * RINGS) return;
    for (let n = 0; n < RINGS; n++) {
      let q = (t - start - n * gap) / time;
      if (q <= 0 || q >= 1) continue;
      if (back) q = 1 - q;
      const z = (0.15 + 25.85 * q ** 2.5) * d, a = q < 0.25 ? q * 3.8 : 0.95 * (1 - (q - 0.25) / 0.75);
      g.beginPath(); g.arc(x * d, y * d, 80 * z, 0, 7);
      g.globalAlpha = a * 0.22; g.lineWidth = 11 * z; g.stroke();
      g.globalAlpha = a * 0.8; g.lineWidth = 3.6 * z; g.stroke();
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
