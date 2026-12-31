/** A robot arm that sorts marbles into a bowl on its own, until a visitor takes over. When a note is sent, it posts the letter. */
import { clamp, dot, ink, local, night, page, sheet, type Frame, type Pen } from './shared.ts';

interface Marble { x: number; y: number; vx: number; vy: number; r: number; kind: number; in: boolean }
interface Letter { x: number; y: number; vy: number; out: boolean }
type Job = 'seek' | 'down' | 'lift' | 'carry' | 'empty';
const LIMB = 60, PRAISE = ['In.', 'Nice one.', 'And again.', 'Too easy.'];

export function arm(el: HTMLElement): Frame {
  el.innerHTML = '<div class="gl bench"><p class="tip">Throw a marble in the bowl</p></div>';
  const box = el.firstElementChild as HTMLElement, tip = box.querySelector<HTMLElement>('.tip')!;
  /** The hand (x, y) goes to (tx, ty). `rail` is where the arm hangs, `side` which way its elbow bends. */
  const a = { x: 0, y: 50, tx: 0, ty: 50, vx: 0, vy: 0, rail: 0, side: 1, open: 1, wide: 11, held: null as Marble | Letter | null, job: 'seek' as Job, since: 0, goal: null as Marble | null, want: null as Marble | null };
  const user = { until: 0, x: 0, y: 0, down: false };
  let marbles: Marble[] = [], W = 0, H = 0, bowl = 0, mail: Letter | null = null, emptying = false, flap = 0, posted = 0, scored = 0, inBowl = 0, used = false, thrown = false, hits = 0;
  const s = sheet(box, (q) => {
    const first = !W;
    W = q.w; H = q.h; bowl = W - Math.min(112, W * 0.24);
    const n = W < 500 ? 6 : 10;
    if (marbles.length !== n) marbles = Array.from({ length: n }, (_, i) => ({ x: 78 + ((bowl - 158) * (i + 0.5)) / n, y: H - 20, vx: 0, vy: 0, r: W < 500 ? 8.5 : 10, kind: i % 4, in: false }));
    for (const b of marbles) b.x = Math.min(b.x, W - 20);
    if (first) a.rail = a.x = a.tx = W * 0.45;
  }), C = s.canvas;
  const half = () => Math.min(54, W * 0.13), floor = () => H - 9, rim = () => H * 0.5;
  const isMail = (b: Marble | Letter | null) => b !== null && b === mail;
  function drop(byHand: boolean) {
    const b = a.held as Marble | null;
    if (!b) return;
    thrown = byHand; a.held = null; a.open = 1;
    b.vx = byHand ? clamp(a.vx, -700, 700) : 0; b.vy = byHand ? clamp(a.vy, -520, 520) : 20;
  }
  C.addEventListener('pointermove', (e) => { [user.x, user.y] = local(e, C); user.until = user.down ? Infinity : performance.now() + 1800; }, { passive: true });
  C.addEventListener('pointerdown', (e) => {
    [user.x, user.y] = local(e, C); user.down = true; user.until = Infinity;
    if (!mail && !a.held) a.want = marbles.map((b) => ({ b, d: Math.hypot(b.x - user.x, b.y - user.y) })).filter((m) => m.d < 60).sort((p, q) => p.d - q.d)[0]?.b ?? null;
    C.setPointerCapture(e.pointerId);
    box.classList.add('hold');
    if (!used) { used = true; tip.classList.add('off'); }
  });
  const up = () => { if (!user.down) return; user.down = false; user.until = performance.now() + 1800; a.want = null; box.classList.remove('hold'); if (a.held && !isMail(a.held)) drop(true); };
  C.addEventListener('pointerup', up); C.addEventListener('pointercancel', up);
  document.addEventListener('note-sent', () => { if (a.held) drop(false); mail = { x: W * 0.42, y: -16, vy: 0, out: false }; a.job = 'seek'; a.since = 0; });

  const near = (x: number, y: number, by = 5) => Math.hypot(a.x - x, a.y - y) < by, go = (x: number, y: number) => { a.tx = x; a.ty = y; };
  const next = (job: Job) => { a.job = job; a.since = 0; };
  function think(dt: number, t: number) {
    a.since += dt;
    if (mail) {
      if (mail.out) { mail.y += 130 * dt; if (mail.y > H * 0.7) { mail = null; posted = 1; next('seek'); } return; }
      if (a.held !== mail) { go(mail.x, mail.y - 12); if (near(mail.x, mail.y - 12, 7) && mail.y > H - 30) { a.held = mail; a.open = 0; } }
      else if (a.y > 54 && a.x > 70) go(a.x, 50);
      else { go(42, H * 0.5 - 22); if (near(42, H * 0.5 - 22)) { a.held = null; a.open = 1; mail.out = true; } }
      return;
    }
    if (t < user.until) {
      go(user.x, clamp(user.y, 24, H - 20));
      const b = a.want;
      if (user.down && !a.held && b) { go(b.x, b.y - 9); if (near(b.x, b.y - 9, 9)) { a.held = b; a.open = 0; b.in = false; } }
      a.job = 'seek'; a.goal = null;
      return;
    }
    if (a.held && a.job === 'seek') a.job = 'lift';
    if (a.job === 'seek') {
      const loose = marbles.filter((b) => !b.in);
      if (!loose.length) { if (a.since > 1.2 && !emptying) { emptying = true; next('empty'); } return; }
      if (!a.goal || a.goal.in) a.goal = loose.reduce((p, q) => (Math.abs(q.x - a.x) < Math.abs(p.x - a.x) ? q : p));
      go(a.goal.x, a.goal.y - 34);
      if (near(a.goal.x, a.goal.y - 34, 9)) next('down');
    } else if (a.job === 'down') {
      const b = a.goal!;
      go(b.x, b.y - 9);
      if (near(b.x, b.y - 9, 4)) { a.held = b; a.open = 0; next('lift'); } else if (a.since > 2.5 || b.in) { a.goal = null; a.job = 'seek'; }
    } else if (a.job === 'lift') { go(a.x, rim() - 24); if (a.y < rim() - 19) a.job = 'carry'; }
    else if (a.job === 'carry') { go(bowl, rim() - 26); if (near(bowl, rim() - 26, 6)) { drop(false); a.goal = null; next('seek'); } }
    else { go(bowl - 90, 40); if (a.since > 1.7) { emptying = false; a.goal = null; next('seek'); } }
  }
  function physics(dt: number) {
    const w = half(), f = floor(), y0 = rim(), walls = [[bowl + w, y0, bowl + w * 0.72, f], ...(emptying ? [] : [[bowl - w, y0, bowl - w * 0.72, f]])] as [number, number, number, number][];
    for (let k = 0; k < 3; k++) {
      const d = dt / 3;
      for (const b of marbles) {
        if (b === a.held) continue;
        b.vy += 900 * d; b.vx *= 1 - 0.55 * d;
        if (emptying && b.x > bowl - w * 1.2) b.vx -= (520 + b.kind * 70) * d;
        b.x += b.vx * d; b.y += b.vy * d;
        if (b.y > f - b.r) { b.y = f - b.r; b.vy = b.vy > 40 ? b.vy * -0.42 : 0; b.vx *= 1 - 1.1 * d; }
        if (b.y < b.r + 6) { b.y = b.r + 6; b.vy = Math.abs(b.vy) * 0.4; }
        if (b.x < b.r + 66) { b.x = b.r + 66; b.vx = Math.abs(b.vx) * 0.5; }
        if (b.x > W - b.r - 4) { b.x = W - b.r - 4; b.vx = -Math.abs(b.vx) * 0.5; }
        for (const [x1, y1, x2, y2] of walls) {
          const ex = x2 - x1, ey = y2 - y1, q = clamp(((b.x - x1) * ex + (b.y - y1) * ey) / (ex * ex + ey * ey), 0, 1), nx = b.x - x1 - ex * q, ny = b.y - y1 - ey * q, l = Math.hypot(nx, ny) || 1, deep = b.r + 2 - l;
          if (deep <= 0) continue;
          b.x += (nx / l) * deep; b.y += (ny / l) * deep;
          const v = (b.vx * nx + b.vy * ny) / l;
          if (v < 0) { b.vx -= (1.4 * v * nx) / l; b.vy -= (1.4 * v * ny) / l; }
        }
      }
      marbles.forEach((p, i) => { for (const q of marbles.slice(i + 1)) {
        const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1, deep = p.r + q.r - l;
        if (deep <= 0) continue;
        const nx = dx / l, ny = dy / l, give = p === a.held ? 0 : q === a.held ? 1 : 0.5;
        p.x -= nx * deep * give; p.y -= ny * deep * give; q.x += nx * deep * (1 - give); q.y += ny * deep * (1 - give);
        const v = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
        if (v >= 0) continue;
        if (p !== a.held) { p.vx += v * 0.75 * nx; p.vy += v * 0.75 * ny; }
        if (q !== a.held) { q.vx -= v * 0.75 * nx; q.vy -= v * 0.75 * ny; }
      } });
    }
    const was = inBowl;
    for (const b of marbles) b.in = b !== a.held && b.x > bowl - w && b.x < bowl + w && b.y > y0 - 2;
    inBowl = marbles.filter((b) => b.in).length;
    if (inBowl <= was) return;
    scored = 1;
    if (used && thrown) { tip.textContent = PRAISE[hits++ % PRAISE.length]!; tip.classList.remove('off'); thrown = false; }
  }

  const envelope = (x: Pen, e: Letter) => { x.save(); x.translate(e.x, e.y); x.fillStyle = '#fff'; x.strokeStyle = ink('acc'); x.lineWidth = 1.6; x.beginPath(); x.roundRect(-14, -9, 28, 18, 2.5); x.fill(); x.stroke(); x.beginPath(); x.moveTo(-13, -8); x.lineTo(0, 2); x.lineTo(13, -8); x.stroke(); x.restore(); };
  function marble(x: Pen, b: Marble) {
    const white = b.kind === 1;
    dot(x, b.x, b.y, b.r, [ink('acc-base'), night() ? '#e8f1ff' : '#ffffff', ink('acc'), night() ? '#7fa6dd' : '#a9d2fb'][b.kind]!);
    x.strokeStyle = white ? ink('tick', 0.9) : ink('acc', 0.25); x.lineWidth = 1; x.stroke();
    dot(x, b.x - b.r * 0.32, b.y - b.r * 0.36, b.r * 0.26, white ? ink('acc-base', 0.35) : 'rgba(255,255,255,.75)');
  }
  function move(dt: number, t: number) {
    if (page.step) for (const b of marbles) if (b !== a.held && Math.random() < 0.5) { b.vy -= Math.min(190, Math.abs(page.step) * 3.4); b.vx -= clamp(page.step, -40, 40) * 1.6 * (Math.random() + 0.3); }
    if (mail && a.held !== mail && !mail.out) { mail.vy += 500 * dt; mail.y = Math.min(H - 21, mail.y + mail.vy * dt); }
    think(dt, t);
    const e = Math.min(1, dt * (t < user.until ? 13 : 6.5)), dx = clamp((a.tx - a.x) * e, -900 * dt, 900 * dt), dy = clamp((a.ty - a.y) * e, -420 * dt, 420 * dt);
    a.x += dx; a.y += dy; a.vx += (dx / dt - a.vx) * 0.4; a.vy += (dy / dt - a.vy) * 0.4;
    a.side += ((a.x < W / 2 ? 1 : -1) - a.side) * Math.min(1, dt * 3);
    a.rail += (clamp(a.x + a.side * 62, 40, W - 40) - a.rail) * Math.min(1, dt * 9);
    if (a.held) { a.held.x = a.x; a.held.y = a.y + (isMail(a.held) ? 12 : 9); }
    physics(dt);
    posted = Math.max(0, posted - dt * 0.5); scored = Math.max(0, scored - dt * 1.6);
  }

  return (dt, t) => {
    const x = s.pen;
    if (!W) return;
    if (dt) move(dt, t);
    x.clearRect(0, 0, W, H);
    const f = floor(), w = half(), y0 = rim(), dark = night(), metal = dark ? '#3a4d70' : '#ffffff', edge = dark ? '#6f86ae' : '#b4c3d6';
    const plate = (X: number, Y: number, wide: number, tall: number, r: number | number[]) => { x.beginPath(); x.roundRect(X, Y, wide, tall, r); };
    // rail and floor
    x.fillStyle = dark ? '#1a2740' : '#dfe8f2'; plate(20, 7, W - 40, 7, 3.5); x.fill(); x.strokeStyle = ink('tick', 0.6); x.lineWidth = 1; x.stroke(); x.fillStyle = ink('tick', 0.35); x.fillRect(20, f, W - 40, 1.4);
    // the letter box: its lamp lights when a letter has gone in
    x.fillStyle = metal; x.strokeStyle = edge; x.lineWidth = 1.2; plate(20, y0, 42, f - y0, [9, 9, 3, 3]); x.fill(); x.stroke();
    if (mail?.out) envelope(x, mail);
    x.fillStyle = metal; plate(20.6, y0 + 8, 40.8, f - y0 - 8.6, 3); x.fill(); x.fillStyle = ink('fg', 0.75); plate(26, y0 + 5, 30, 4, 2); x.fill();
    if (posted > 0) { x.shadowColor = ink('acc-base'); x.shadowBlur = 14 * posted; }
    dot(x, 41, y0 + 24, 4, posted > 0 ? ink('acc-base') : ink('tick', 0.5)); x.shadowBlur = 0;
    // the bowl is clear glass, and its left side swings open to empty it
    x.fillStyle = ink('acc-base', 0.1 + scored * 0.22); x.beginPath(); x.moveTo(bowl - w, y0); x.lineTo(bowl - w * 0.72, f); x.lineTo(bowl + w * 0.72, f); x.lineTo(bowl + w, y0); x.fill();
    for (const b of marbles) marble(x, b);
    x.lineWidth = 3; x.lineCap = 'round'; x.strokeStyle = dark ? 'rgba(190,215,255,.55)' : 'rgba(120,150,190,.6)'; x.beginPath(); x.moveTo(bowl + w, y0); x.lineTo(bowl + w * 0.72, f); x.lineTo(bowl - w * 0.72, f); x.stroke();
    flap += ((emptying ? 1 : 0) - flap) * Math.min(1, (dt || 1) * 8);
    x.save(); x.translate(bowl - w, y0); x.rotate(flap * 1.15); x.beginPath(); x.moveTo(0, 0); x.lineTo(w * 0.28, f - y0); x.stroke(); x.restore();
    dot(x, bowl - w, y0, 3, ink('acc'));
    x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(bowl + w * 0.72, y0 + 8); x.lineTo(bowl + w * 0.56, f - 9); x.stroke();
    if (mail && !mail.out) envelope(x, mail);
    // the arm: two limbs of one length, so the elbow follows from where the shoulder and the hand are
    const sx = a.rail, sy = 19, gx = a.x, gy = a.y - 15, d = clamp(Math.hypot(gx - sx, gy - sy), 6, LIMB * 2 - 1), dir = Math.atan2(gy - sy, gx - sx), bend = Math.acos(clamp(d / (2 * LIMB), -1, 1)) * (a.side > 0 ? 1 : -1);
    const ex = sx + LIMB * Math.cos(dir + bend), ey = Math.max(12, sy + LIMB * Math.sin(dir + bend)), hx = sx + d * Math.cos(dir), hy = sy + d * Math.sin(dir);
    const line = (x1: number, y1: number, x2: number, y2: number, wide: number, colour: string) => { x.strokeStyle = colour; x.lineWidth = wide; x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke(); };
    const limb = (x1: number, y1: number, x2: number, y2: number, wide: number) => { line(x1, y1, x2, y2, wide + 2.4, edge); line(x1, y1, x2, y2, wide, metal); line(x1 + (x2 - x1) * 0.3, y1 + (y2 - y1) * 0.3, x1 + (x2 - x1) * 0.7, y1 + (y2 - y1) * 0.7, 2, ink('acc-base', 0.8)); };
    const joint = (X: number, Y: number, r: number) => { dot(x, X, Y, r, ink('acc')); dot(x, X, Y, r * 0.42, metal); };
    x.fillStyle = metal; x.strokeStyle = edge; x.lineWidth = 1.2; plate(sx - 21, 3, 42, 17, 6); x.fill(); x.stroke(); x.fillStyle = ink('acc'); plate(sx - 14, 8, 28, 3, 1.5); x.fill();
    x.lineCap = 'round'; limb(sx, sy, ex, ey, 15); limb(ex, ey, hx, hy, 11); joint(sx, sy, 8.4); joint(ex, ey, 7.6);
    a.wide += (6 + a.open * 5 - a.wide) * Math.min(1, (dt || 1) * 14);
    x.strokeStyle = ink('soft'); x.lineWidth = 2.6; x.lineJoin = 'round';
    for (const k of [-1, 1]) { x.beginPath(); x.moveTo(hx + k * 3, hy + 3); x.lineTo(hx + k * (a.wide + 4.5), hy + 12); x.lineTo(hx + k * (a.wide + 1.5), hy + 23); x.stroke(); }
    joint(hx, hy, 8);
    if (a.held) { x.shadowColor = ink('acc-base'); x.shadowBlur = 9; dot(x, hx, hy, 3.4, ink('acc-base')); x.shadowBlur = 0; }
  };
}
