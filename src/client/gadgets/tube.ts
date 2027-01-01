/** Liquid in a glass tube. It leans and slops as the page is scrolled and ripples under the pointer. A small submarine patrols it, and comes to look at whoever is over the glass. */
import { clamp, dot, ink, local, night, page, sheet, TAU, type Frame, type Pen } from './shared.ts';

const sub = { x: 0, y: 0, vx: 0, vy: 0, tilt: 0, face: 1, want: 1, goal: 0, prop: 0, scope: 0, rode: 0 };
/** White, nose to the right. */
function submarine(x: Pen, k: number) {
  const dark = night(), hull = dark ? '#e6effb' : '#ffffff', edge = ink('acc');
  x.save(); x.translate(sub.x, sub.y); x.rotate(sub.tilt); x.scale(sub.face * k, k);
  const beam = x.createLinearGradient(30, 0, 96, 0);
  beam.addColorStop(0, 'rgba(255,255,255,.5)'); beam.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = beam; x.beginPath(); x.moveTo(29, -1); x.lineTo(96, -15); x.lineTo(96, 17); x.lineTo(29, 4); x.fill();
  x.fillStyle = edge; x.beginPath(); x.ellipse(-33, 0, 1.8, 2 + 7 * Math.abs(Math.cos(sub.prop)), 0, 0, TAU); x.fill(); x.fillRect(-34, -1.2, 8, 2.4);
  x.beginPath();
  for (const s of [-1, 1]) { x.moveTo(-20, 2 * s); x.lineTo(-30, 11 * s); x.lineTo(-25, 11 * s); x.lineTo(-13, 4 * s); }
  x.fill();
  const up = -17 - sub.scope * 11;
  x.lineCap = 'round'; x.lineWidth = 2; x.strokeStyle = edge; x.beginPath(); x.moveTo(1, -13); x.lineTo(1, up); x.lineTo(6, up); x.stroke();
  x.lineWidth = 1.5; x.fillStyle = hull; x.beginPath(); x.roundRect(-8, -17, 17, 10, [5, 5, 0, 0]); x.fill(); x.stroke();
  const body = x.createLinearGradient(0, -10, 0, 10);
  body.addColorStop(0, hull); body.addColorStop(0.55, hull); body.addColorStop(1, dark ? '#a9bfdf' : '#c6d9ee');
  x.fillStyle = body; x.beginPath(); x.moveTo(-17, -9.5); x.lineTo(14, -9.5); x.bezierCurveTo(25, -9.5, 31, -5, 31, 0); x.bezierCurveTo(31, 5, 25, 9.5, 14, 9.5); x.lineTo(-17, 9.5); x.bezierCurveTo(-24, 8, -28, 3, -28, 0); x.bezierCurveTo(-28, -3, -24, -8, -17, -9.5); x.fill(); x.stroke();
  for (const X of [-12, 0, 12]) { dot(x, X, -1, 3.6, edge); dot(x, X, -1, 2.2, dark ? '#fff3c4' : '#bfe2ff'); }
  dot(x, 28.5, 1, 2, ink('acc-base'));
  x.restore();
}

export function tube(el: HTMLElement): Frame {
  el.innerHTML = '<div class="gl"><div class="vessel"></div></div>';
  const box = el.querySelector<HTMLElement>('.vessel')!, STEP = 6;
  let n = 0, high = new Float32Array(0), speed = new Float32Array(0);
  let bubbles: { x: number; y: number; r: number; v: number }[] = [];
  const drops: { x: number; y: number; vx: number; vy: number; r: number }[] = [], wake: { x: number; y: number; r: number; vx: number }[] = [];
  const s = sheet(box, ({ w, h }) => {
    n = Math.ceil(w / STEP) + 1; high = new Float32Array(n); speed = new Float32Array(n);
    sub.x = sub.goal = w * 0.66; sub.y = h * 0.68;
    bubbles = Array.from({ length: Math.round(w / 60) }, () => ({ x: Math.random() * w, y: Math.random(), r: 1 + Math.random() * 2.6, v: 0.1 + Math.random() * 0.16 }));
  });
  let lean = 0, leaning = 0, was: readonly [number, number] | null = null;
  const push = (X: number, force: number, wide = 5) => { const c = X / STEP; for (let i = Math.max(0, Math.floor(c - wide * 3)); i < Math.min(n, c + wide * 3); i++) speed[i]! += force * Math.exp(-((i - c) ** 2) / (2 * wide * wide)); };
  box.addEventListener('pointermove', (e) => {
    const p = local(e, s.canvas);
    if (was) { const dx = clamp(p[0] - was[0], -30, 30); push(p[0], clamp(p[1] - was[1], -14, 14) * 9); push(p[0] + Math.sign(dx) * 24, -Math.abs(dx) * 2.4, 4); }
    was = p;
  }, { passive: true });
  box.addEventListener('pointerleave', () => { was = null; });
  box.addEventListener('click', (e) => {
    const [X] = local(e as PointerEvent, s.canvas), Y = s.h * 0.36 + (high[Math.round(X / STEP)] ?? 0);
    push(X, 330, 4);
    for (let i = 0; i < 16; i++) drops.push({ x: X + (Math.random() - 0.5) * 20, y: Y, vx: (Math.random() - 0.5) * 170, vy: -90 - Math.random() * 170, r: 1.4 + Math.random() * 2.4 });
  });
  /** How far the surface is from rest at x. */
  const at = (X: number) => { const q = clamp(X / STEP, 0, n - 1.001), i = Math.floor(q); return high[i]! + (high[i + 1]! - high[i]!) * (q - i); };

  return (dt, t) => {
    const { pen: x, w: W, h: H } = s;
    if (!W) return;
    leaning += ((clamp(page.drift / 2600, -1, 1) * H * 0.34 - lean) * 30 - leaning * 4.2) * dt; lean += leaning * dt;
    if (page.step) push(W * (0.2 + 0.6 * Math.abs(Math.sin(t * 0.0013))), clamp(page.step, -60, 60) * 2.2, 7);
    // Two small steps a frame keep the springs between the columns calm.
    for (let k = 0; k < 2; k++) {
      const d = dt / 2;
      for (let i = 0; i < n; i++) { const h = high[i]!, rest = lean * (i / (n - 1) - 0.5) * 2; speed[i]! += ((rest - h) * 16 + ((high[i - 1] ?? h) + (high[i + 1] ?? h) - 2 * h) * 1500 - speed[i]! * 1.7) * d; }
      for (let i = 0; i < n; i++) high[i] = clamp(high[i]! + speed[i]! * d, -H * 0.42, H * 0.42);
    }
    const base = H * 0.36, top = (i: number) => base + high[i]! + Math.sin(i * 0.13 - t * 0.0017) * 2;
    x.clearRect(0, 0, W, H);
    const layer = (f: (i: number) => number, fill: string | CanvasGradient) => { x.beginPath(); x.moveTo(-2, H + 2); for (let i = 0; i < n; i++) x.lineTo(i * STEP, f(i)); x.lineTo(W + 2, H + 2); x.closePath(); x.fillStyle = fill; x.fill(); };
    layer((i) => base - 5 - high[n - 1 - i]! * 0.5 + Math.sin(i * 0.09 + t * 0.0011) * 3, ink('acc-base', 0.3));
    const water = x.createLinearGradient(0, base - 20, 0, H);
    water.addColorStop(0, ink('acc-base', 0.78)); water.addColorStop(1, ink('water', 0.92));
    layer(top, water);
    x.beginPath(); for (let i = 0; i < n; i++) x.lineTo(i * STEP, top(i) + 1); x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 2; x.stroke();
    for (const b of bubbles) { b.y -= b.v * dt * (1 + page.speed / 900); const y0 = base + at(b.x); dot(x, b.x + Math.sin(t * 0.002 + b.r * 9) * 3, y0 + (H - y0) * b.y, b.r, 'rgba(255,255,255,.5)'); if (b.y < 0.03) { b.y = 1; b.x = Math.random() * W; } }
    for (let i = drops.length; i--;) {
      const d = drops[i]!;
      d.vy += 620 * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.vy > 0 && d.y > base + at(d.x)) { push(d.x, d.vy * 0.22, 2); drops.splice(i, 1); } else dot(x, d.x, d.y, d.r, ink('acc-base', 0.85));
    }
    // The submarine goes from end to end, or follows the pointer while it is over the glass.
    const q = s.canvas.getBoundingClientRect(), px = page.x - q.left, py = page.y - q.top, over = !!was && px > 0 && px < W && py > -10 && py < H + 10, k = Math.min(1, H / 84);
    if (dt) {
      const ease = (r: number) => Math.min(1, dt * r);
      if (!over && Math.abs(sub.goal - sub.x) < 30) sub.goal = sub.goal > W / 2 ? 70 + Math.random() * W * 0.2 : W - 70 - Math.random() * W * 0.2;
      const gx = over ? clamp(px - sub.want * 46, 52, W - 52) : sub.goal, gy = over ? clamp(py, base + 20 * k, H - 16 * k) : base + (H - base) * 0.5 + Math.sin(t * 0.0006) * 7, far = gx - sub.x, fast = over ? 190 : 46;
      if (Math.abs(far) > 14) sub.want = Math.sign(far);
      sub.face += (sub.want - sub.face) * ease(4);
      sub.vx += (clamp(far * 1.4, -fast, fast) - sub.vx) * ease(2.2); sub.vy += ((gy - sub.y) * 1.8 - sub.vy) * ease(3);
      sub.x += sub.vx * dt; sub.y += sub.vy * dt + (at(sub.x) - sub.rode) * 0.35; sub.rode = at(sub.x);
      sub.y = clamp(sub.y, base + at(sub.x) + 13 * k, H - 13 * k);
      sub.tilt += (clamp(sub.vy / 90, -0.3, 0.3) * Math.sign(sub.face) + (lean / H) * 0.6 - sub.tilt) * ease(4);
      sub.prop += dt * (5 + Math.abs(sub.vx) * 0.25); sub.scope += ((sub.y - base - at(sub.x) < 30 * k ? 1 : 0) - sub.scope) * ease(3);
      if (Math.random() < dt * (2 + Math.abs(sub.vx) * 0.12)) wake.push({ x: sub.x - sub.face * 31 * k, y: sub.y + (Math.random() - 0.5) * 6, r: 0.8 + Math.random() * 1.9, vx: -sub.vx * 0.15 });
    }
    for (let i = wake.length; i--;) { const b = wake[i]!; b.y -= (16 + b.r * 9) * dt; b.x += b.vx * dt; if (b.y < base + at(b.x) + 2) wake.splice(i, 1); else dot(x, b.x, b.y, b.r, 'rgba(255,255,255,.7)'); }
    submarine(x, k);
  };
}
