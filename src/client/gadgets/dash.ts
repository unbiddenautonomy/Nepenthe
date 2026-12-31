/** A speedometer that keeps your best, and a tape that runs with your scrolling, true to size, and never starts over. */
import { root, still } from '../env.ts';
import { clamp, ink, night, page, sheet, type Frame } from './shared.ts';

const polar = (r: number, deg: number) => { const t = (deg * Math.PI) / 180; return `${(59 + r * Math.sin(t)).toFixed(1)} ${(60 - r * Math.cos(t)).toFixed(1)}`; };
const ARC = `M${polar(45, -110)}A45 45 0 1 1 ${polar(45, 110)}`;
const ticks = (len: number, n: number) => Array.from({ length: n + 1 }, (_, i) => { const a = -110 + (220 * i) / n; return `M${polar(38, a)}L${polar(38 - len, a)}`; }).join('');
const METRE = 96 / 0.0254;
const LENGTHS: [number, string][] = [[0.5, 'a cat'], [1, 'a guitar'], [2, 'a bed'], [5, 'a giraffe'], [12, 'a bus'], [50, 'an Olympic pool'], [100, 'a sprint track'], [330, 'the Eiffel Tower laid flat'], [1000, 'a whole kilometre'], [1e9, '']];
function remark(metres: number) {
  const i = LENGTHS.findIndex(([m]) => m > metres), [m, what] = LENGTHS[i]!, was = LENGTHS[i - 1]?.[1], long = `${m.toLocaleString('en')} m`;
  if (!was) return `${what.charAt(0).toUpperCase()}${what.slice(1)} is ${long} long. Keep going.`;
  return what ? `Longer than ${was}. Next: ${what}, ${long}.` : `Longer than ${was}. You can stop now.`;
}

export function dash(el: HTMLElement): Frame {
  el.innerHTML = `<div class="gl dial"><svg width="122" height="88" viewBox="0 0 118 85" aria-hidden="true"><path class="tr" d="${ARC}"/><path class="vl" pathLength="100" stroke-dasharray="0 200" d="${ARC}"/><path class="tk" d="${ticks(4, 22)}"/><path class="tk mj" d="${ticks(8, 4)}"/><g class="best"><path class="bst" d="M59 9.5l-4.6-7.4h9.2z"/></g><g class="hand"><path class="nd" d="M59 67V27"/></g><circle class="hb" cx="59" cy="60" r="4.4"/></svg><p class="rd"><b>0</b><span>px/s</span><span class="bs">Best 0</span></p></div><div class="gl tape"><p class="odo"><span><span class="lab">You have scrolled</span><b>0.00 m</b></span><span></span></p></div>`;
  const q = (c: string) => el.querySelector<HTMLElement>(c)!;
  const value = q('.vl'), hand = q('.hand'), best = q('.best'), read = q('.rd b'), top = q('.bs'), odo = q('.odo b'), note = q('.odo>span:last-child'), s = sheet(q('.tape'));
  const mono = getComputedStyle(root).getPropertyValue('--mono'), dial = (v: number) => Math.min(1, (1 - Math.exp(-v / 1900)) * 0.95 + 0.03), turn = (v: number) => `rotate(${(-110 + 220 * v).toFixed(1)} 59 60)`;
  let needle = 0.05, swing = 0, at = page.total, frame = 0;
  return (dt, t) => {
    const goal = dial(page.speed) + (still ? 0 : Math.sin(t * 0.0023) * 0.012);
    swing += ((goal - needle) * 95 - swing * 11) * dt;
    needle = dt ? clamp(needle + swing * dt, 0, 1) : goal;
    hand.setAttribute('transform', turn(needle)); value.setAttribute('stroke-dasharray', `${(needle * 100).toFixed(1)} 200`); best.setAttribute('transform', turn(dial(page.best)));
    at += (page.total - at) * (dt ? Math.min(1, dt * 14) : 1);
    const metres = at / METRE;
    if (frame++ % 5 === 0 || !dt) {
      read.textContent = String(page.speed < 20 ? 0 : Math.round(page.speed / 10) * 10);
      top.textContent = `Best ${(Math.round(page.best / 10) * 10).toLocaleString('en')}`;
      odo.textContent = `${metres < 100 ? metres.toFixed(2) : metres.toFixed(0)} m`;
      const line = remark(metres);
      if (note.textContent !== line) note.textContent = line;
    }
    const { pen: x, w: W, h: H } = s;
    if (!W) return;
    const y = H * 0.46, b = H * 0.42, cm = METRE / 100, mid = W / 2, dark = night(), steel = x.createLinearGradient(0, y, 0, y + b);
    x.clearRect(0, 0, W, H);
    steel.addColorStop(0, dark ? '#33476b' : '#ffffff'); steel.addColorStop(0.5, dark ? '#233450' : '#eef4fa'); steel.addColorStop(1, dark ? '#1a2740' : '#d6e1ee');
    x.fillStyle = steel; x.fillRect(0, y, W, b); x.fillStyle = ink('tick', 0.5); x.fillRect(0, y, W, 1); x.fillRect(0, y + b - 1, W, 1);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    for (let c = Math.max(0, Math.floor((at - mid) / cm) - 1); c * cm < at + W - mid + cm; c++) {
      const X = mid + c * cm - at, ten = c % 10 === 0;
      x.fillStyle = ink(ten ? 'acc' : 'soft', ten ? 1 : 0.7); x.fillRect(X - 0.7, y + 1, ten ? 2 : 1.4, ten ? 20 : 14);
      x.fillStyle = ink('mute', 0.6); for (let k = 1; k < 10; k++) x.fillRect(X + (cm * k) / 10 - 0.4, y + 1, 0.8, k === 5 ? 10 : 6);
      x.font = `${ten ? 600 : 500} ${ten ? 14 : 13}px ${mono}`; x.fillStyle = ink(ten ? 'acc' : 'mute'); x.fillText(c && c % 100 === 0 ? `${c / 100} m` : String(c % 100), X, y + b - 9);
    }
    x.fillStyle = ink('acc');
    if (mid - at > 0) x.fillRect(mid - at - 5, y - 4, 5, b + 8);
    x.fillRect(mid - 1, y - 7, 2, 30); x.beginPath(); x.moveTo(mid - 6, y - 9); x.lineTo(mid + 6, y - 9); x.lineTo(mid, y - 1); x.fill();
    for (const [edge, dir] of [[0, 1], [W, -1]] as const) { const fade = x.createLinearGradient(edge, 0, edge + dir * 70, 0); fade.addColorStop(0, ink('pan', 0.9)); fade.addColorStop(1, ink('pan', 0)); x.fillStyle = fade; x.fillRect(Math.min(edge, edge + dir * 70), y, 70, b); }
  };
}
