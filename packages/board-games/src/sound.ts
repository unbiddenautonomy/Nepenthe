/** Every sound is made on the spot from the theme's own knock, so no file is loaded. */
import type { Theme } from '../themes/types.ts';
import type { Happening } from './session.ts';

let ctx: AudioContext | null = null, hiss: AudioBuffer | null = null;
function knock(s: Theme['sound'], at: number, volume: number, lift = 1) {
  const c = ctx!, out = c.createGain();
  out.gain.value = volume; out.connect(c.destination);
  s.partials.forEach((p, i) => {
    const o = c.createOscillator(), g = c.createGain(), ring = s.ring / (1 + i * 0.7);
    o.type = s.wave; o.frequency.setValueAtTime(s.pitch * p * lift, at); o.frequency.exponentialRampToValueAtTime(s.pitch * p * lift * 0.92, at + ring * 2);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.5 / (i + 1), at + 0.0015); g.gain.exponentialRampToValueAtTime(0.0004, at + ring * 3.5);
    o.connect(g).connect(out); o.start(at); o.stop(at + ring * 4);
  });
  const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  n.buffer = hiss; f.type = 'bandpass'; f.frequency.value = Math.min(9000, s.pitch * 2.4 * lift); f.Q.value = 0.9;
  g.gain.setValueAtTime(s.click, at); g.gain.exponentialRampToValueAtTime(0.0004, at + 0.028);
  n.connect(f).connect(g).connect(out); n.start(at); n.stop(at + 0.04);
}
export function play(theme: Theme, h: Happening) {
  try {
    ctx ??= new AudioContext();
    if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate / 10, ctx.sampleRate); const d = hiss.getChannelData(0); let v = 22222; for (let i = 0; i < d.length; i++) { v = (Math.imul(v, 1103515245) + 12345) | 0; d[i] = v / 0x80000000; } }
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime + 0.005, s = theme.sound;
    if (h === 'move') knock(s, t, 0.32);
    else if (h === 'capture') { knock(s, t, 0.3, 1.12); knock(s, t + 0.07, 0.36, 0.9); }
    else if (h === 'dice') for (const [d, v, l] of [[0, 0.22, 1.3], [0.07, 0.26, 1.1], [0.15, 0.18, 1.45], [0.24, 0.14, 1.2], [0.36, 0.08, 1.35]] as const) knock(s, t + d, v, l);
    else if (h === 'check') knock(s, t + 0.12, 0.28, 1.5);
    else if (h === 'win') [1, 1.25, 1.5].forEach((l, i) => knock(s, t + 0.18 + i * 0.13, 0.3, l));
  } catch { /* no sound on this device */ }
}
