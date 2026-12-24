/** The instruments in the glass dividers. Each is a small drawing, plus a line in MOVE that reads something real:
 *  the scroll speed, how far down the page the visitor is, the clock, or the pointer. */
import { all, covered, root, still } from './env.ts';

const polar = (x: number, y: number, r: number, deg: number) => { const t = (deg * Math.PI) / 180; return `${(x + r * Math.sin(t)).toFixed(1)} ${(y - r * Math.cos(t)).toFixed(1)}`; };
const arc = (x: number, y: number, r: number, a: number, b: number) => `M${polar(x, y, r, a)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${polar(x, y, r, b)}`;
const ticks = (x: number, y: number, r: number, len: number, a: number, b: number, n: number) =>
  Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return `M${polar(x, y, r, t)}L${polar(x, y, r - len, t)}`; }).join('');
const count = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
const HUNDRED = 'pathLength="100" stroke-dasharray="0 200"';

type Name = 'cam' | 'speed' | 'trio' | 'scope' | 'bars' | 'tape' | 'vial' | 'tube';
const DRAW: Record<Name, (w: number, h: number) => string> = {
  cam: () => `<div class="gl fix" style="--w:132px"><svg width="98" height="44" viewBox="0 0 98 44"><circle class="c1" cx="22" cy="22" r="17"/><circle class="c2" cx="22" cy="22" r="11"/><g data-i="eye"><circle class="c3" cx="22" cy="22" r="6"/><circle class="c4" cx="24" cy="19.6" r="1.7"/></g><circle class="c1" cx="64" cy="22" r="17"/><circle class="c2" cx="64" cy="22" r="11"/><circle class="c1" cx="64" cy="22" r="5"/><circle class="bl" cx="92" cy="22" r="3"/></svg></div>`,
  speed: () => `<div class="gl fix" style="--w:228px"><svg width="118" height="85" viewBox="0 0 118 85"><path class="tr" d="${arc(59, 60, 45, -110, 110)}"/><path class="vl" ${HUNDRED} data-i="value" d="${arc(59, 60, 45, -110, 110)}"/><path class="tk" d="${ticks(59, 60, 38, 4, -110, 110, 22)}"/><path class="tk mj" d="${ticks(59, 60, 38, 8, -110, 110, 4)}"/><g data-i="needle" data-p="59 60 -110 110"><path class="nd" d="M59 67V27"/></g><circle class="hb" cx="59" cy="60" r="4"/></svg><p class="rd"><b data-i="read" style="font-weight:500">0</b><span>px/s</span></p></div>`,
  trio: (w) => `<div class="gl fix" style="--w:${w}px"><svg width="${Math.min(w - 20, 270)}" height="76" viewBox="0 0 270 76"><circle class="tr" cx="45" cy="38" r="33"/><path class="tk" d="${ticks(45, 38, 27, 4, 0, 330, 11)}"/><g data-i="second" data-p="45 38"><path class="nd" d="M45 45V15"/></g><circle class="hb" cx="45" cy="38" r="3"/>
    <path class="tr" d="${arc(135, 38, 33, -130, 130)}"/><path class="vl" ${HUNDRED} data-i="value" d="${arc(135, 38, 33, -130, 130)}"/><path class="tk" d="${ticks(135, 38, 27, 4, -130, 130, 12)}"/><g data-i="needle" data-p="135 38 -130 130"><path class="nd" d="M135 44V14"/></g><circle class="hb" cx="135" cy="38" r="3"/>
    <circle class="tr" cx="225" cy="38" r="33"/><circle class="tr" cx="225" cy="38" r="22"/><path class="vl" ${HUNDRED} data-i="depth" d="${arc(225, 38, 33, 0, 359.9)}"/><path class="vl" style="opacity:.45" ${HUNDRED} data-i="left" d="${arc(225, 38, 22, 0, 359.9)}"/></svg></div>`,
  scope: (w, h) => `<div class="gl"><svg class="fade" width="${w - 24}" height="${h}"><line class="ax" x1="0" x2="${w - 24}" y1="${h / 2}" y2="${h / 2}"/><path class="wv" data-i="wave" data-p="${w - 24} ${h}"/></svg></div>`,
  bars: (w, h) => `<div class="gl"><svg class="fade" width="${w - 24}" height="${h}"><path class="bs" data-i="bars" data-p="${w - 24} ${h}"/></svg></div>`,
  tape: (w, h) => `<div class="gl"><svg class="fade" width="${w - 24}" height="${h}"><g data-i="tape" data-p="${w - 24}"><path class="tk" d="${count(101, (i) => (i % 10 ? `M${i * 10} ${h / 2 - 10}v${i % 5 ? 7 : 12}` : ''))}"/><path class="tk mj" d="${count(11, (i) => `M${i * 100} ${h / 2 - 14}v18`)}"/>${count(11, (i) => `<text x="${i * 100}" y="${h / 2 + 22}">${i * 10}</text>`)}</g><path class="nd" d="M${(w - 24) / 2} ${h / 2 - 26}v34"/></svg></div>`,
  vial: (w) => { const v = Math.round(Math.min(400, w * 0.7)); return `<div class="gl"><div class="vial" style="width:${v}px"><i class="bub" data-i="bubble" data-p="${v / 2 - 30}"></i></div></div>`; },
  tube: (w) => { const v = Math.round(w * 0.84); return `<div class="gl"><div class="tube" style="width:${v}px;--h:${v}px"><i></i><i style="--d:-2.75s"></i></div></div>`; },
};
/** Which two instruments sit in each divider, from the top of the page down. */
const PLAN: [Name, Name][] = [['vial', 'cam'], ['speed', 'scope'], ['cam', 'tape'], ['bars', 'trio'], ['cam', 'tube']];
export function divider(i: number, x: number, y: number, w: number, h: number) {
  const two = PLAN[i % PLAN.length]!;
  const fixed: Partial<Record<Name, number>> = { cam: 132, speed: 228, trio: w < 600 ? w - 12 : 300 };
  const rest = w - 18 - two.reduce((n, k) => n + (fixed[k] ?? 0), 0);
  const inner = two.map((k) => (fixed[k] ? DRAW[k](fixed[k]!, h - 12) : rest > 70 ? DRAW[k](rest, h - 12) : '')).join('');
  return `<div class="dv" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${inner}</div>`;
}

const now = {
  t: 0, y: scrollY, frame: 0,
  speed: 0, signed: 0, /** 0 to 1 */ push: 0,
  needle: 0.05, needleV: 0, bubble: 0, bubbleV: 0,
  depth: 0, heat: 0, trail: Array<number>(420).fill(0),
  px: 0, py: 0,
};
const MOVE: Record<string, (e: Element, p: number[]) => void> = {
  needle: (e, [x, y, a, b]) => e.setAttribute('transform', `rotate(${(a! + (b! - a!) * now.needle).toFixed(1)} ${x} ${y})`),
  value: (e) => e.setAttribute('stroke-dasharray', `${(now.needle * 100).toFixed(1)} 200`),
  read: (e) => { if (now.frame % 5 === 0) e.textContent = String(now.speed < 20 ? 0 : Math.round(now.speed / 10) * 10); },
  second: (e, [x, y]) => e.setAttribute('transform', `rotate(${(((Date.now() / 1000) % 60) * 6).toFixed(1)} ${x} ${y})`),
  depth: (e) => e.setAttribute('stroke-dasharray', `${(now.depth * 100).toFixed(1)} 200`),
  left: (e) => e.setAttribute('stroke-dasharray', `${((1 - now.depth) * 100).toFixed(1)} 200`),
  tape: (e, [w]) => e.setAttribute('transform', `translate(${(w! / 2 - now.depth * 1000).toFixed(1)} 0)`),
  bubble: (e, [reach]) => { (e as HTMLElement).style.transform = `translateX(${(now.bubble * reach!).toFixed(1)}px) scaleX(${(1 + Math.min(0.5, Math.abs(now.bubbleV) * 0.25)).toFixed(3)})`; },
  eye: (e) => e.setAttribute('transform', `translate(${(now.px * 3).toFixed(1)} ${(now.py * 3).toFixed(1)})`),
  wave: (e, [w, h]) => {
    const n = Math.floor(w! / 4), last = now.trail.length - 1;
    let d = '';
    for (let i = 0; i <= n; i++) d += `${i ? 'L' : 'M'}${i * 4} ${(h! / 2 + Math.sin(i * 0.34 - now.t * 0.0042) * Math.sin(i * 0.071 + now.t * 0.0009) * (7 + now.trail[Math.max(0, last - (n - i))]! * 30)).toFixed(1)}`;
    e.setAttribute('d', d);
  },
  bars: (e, [w, h]) => {
    let d = '';
    for (let i = 0; i < Math.floor(w! / 10); i++) {
      const tall = 1.5 + Math.abs(Math.sin(i * 0.52 + now.t * 0.0011) * Math.sin(i * 0.23 - now.t * 0.0007)) * (8 + now.push * 26);
      d += `M${i * 10 + 5} ${(h! / 2 - tall).toFixed(1)}V${(h! / 2 + tall).toFixed(1)}`;
    }
    e.setAttribute('d', d);
  },
};

type Part = () => void;
let parts = new Map<Element, Part[]>();
const live = new Set<Element>();
let running = false;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function step(t: number) {
  if (!live.size) { running = false; return; }
  requestAnimationFrame(step);
  if (covered() || document.hidden) return;
  const dt = clamp((t - now.t) / 1000, 0.004, 0.05), dy = scrollY - now.y, raw = Math.abs(dy) / dt;
  now.t = t; now.y = scrollY; now.frame++;
  now.speed += (raw - now.speed) * (raw > now.speed ? 0.22 : 0.045);
  now.signed += (dy / dt - now.signed) * 0.12;
  now.push = 1 - Math.exp(-now.speed / 1300);
  now.depth = clamp(scrollY / Math.max(1, root.scrollHeight - innerHeight), 0, 1);
  // The needle and the bubble are springs, so they overshoot a little and settle.
  const goal = Math.min(1, now.push * 0.93 + 0.055 + Math.sin(t * 0.0023) * 0.022 + Math.sin(t * 0.0081) * 0.01);
  now.needleV += ((goal - now.needle) * 95 - now.needleV * 11) * dt;
  now.needle = clamp(now.needle + now.needleV * dt, 0, 1);
  const tilt = clamp(now.px * 0.55 - now.signed / 2600 + Math.sin(t * 0.0008) * 0.12, -1, 1);
  now.bubbleV += ((tilt - now.bubble) * 42 - now.bubbleV * 7) * dt;
  now.bubble = clamp(now.bubble + now.bubbleV * dt, -1, 1);
  now.heat += (now.push - now.heat) * 0.1;
  now.trail.push(now.heat); now.trail.shift();
  for (const d of live) for (const move of parts.get(d) ?? []) move();
}
const seen = new IntersectionObserver((list) => {
  for (const e of list) { e.target.classList.toggle('live', e.isIntersecting); if (e.isIntersecting) live.add(e.target); else live.delete(e.target); }
  if (live.size && !running && !still) { running = true; now.y = scrollY; now.t = performance.now(); requestAnimationFrame(step); }
});
/** Connects freshly drawn dividers. */
export function wire() {
  seen.disconnect(); live.clear(); parts = new Map();
  for (const d of all('.dv')) {
    const list = all('[data-i]', d).map((e): Part => { const move = MOVE[e.dataset.i!]!, p = (e.dataset.p ?? '').split(' ').map(Number); return () => move(e, p); });
    list.forEach((move) => move());
    parts.set(d, list);
    seen.observe(d);
  }
}
addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; now.px = (e.clientX / innerWidth) * 2 - 1; now.py = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
