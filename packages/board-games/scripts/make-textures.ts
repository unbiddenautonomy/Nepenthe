/**
 * Draws every stone and wood texture from a seed, so none is borrowed and each can be redrawn.
 *
 *   node scripts/make-textures.ts [theme]
 *
 * All of them repeat without a seam: the noise lies on a grid that wraps round.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { rng } from '@nepenthe/board-core/rng';

const SIZE = 1024;
type Rgb = [number, number, number];
type Noise = (x: number, y: number, period: number) => number;

/** Gradient noise from -1 to 1 that repeats every `period` cells. */
function noise(seed: number): Noise {
  const r = rng(seed, 'texture'), turn = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = r.below(i + 1); [turn[i], turn[j]] = [turn[j]!, turn[i]!]; }
  const gx = turn.map((v) => Math.cos((v / 256) * Math.PI * 2)), gy = turn.map((v) => Math.sin((v / 256) * Math.PI * 2));
  const at = (x: number, y: number) => turn[(turn[x & 255]! + y) & 255]!, ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const wrap = (v: number, p: number) => ((v % p) + p) % p;
  return (x, y, p) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, x0 = wrap(xi, p), x1 = wrap(xi + 1, p), y0 = wrap(yi, p), y1 = wrap(yi + 1, p);
    const dot = (cx: number, cy: number, dx: number, dy: number) => { const g = at(cx, cy); return gx[g]! * dx + gy[g]! * dy; };
    const u = ease(fx), v = ease(fy);
    const top = dot(x0, y0, fx, fy) * (1 - u) + dot(x1, y0, fx - 1, fy) * u, low = dot(x0, y1, fx, fy - 1) * (1 - u) + dot(x1, y1, fx - 1, fy - 1) * u;
    return (top * (1 - v) + low * v) * 1.5;
  };
}
/** Several sizes of noise added together. x and y run from 0 to 1 across the picture. */
const layers = (n: Noise, x: number, y: number, cells: number, count: number, fade = 0.5) => {
  let sum = 0, size = 1, total = 0;
  for (let i = 0, p = cells; i < count; i++, p *= 2) { sum += n(x * p + i * 7, y * p + i * 13, p) * size; total += size; size *= fade; }
  return sum / total;
};
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (s: string): Rgb => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

type Marble = { seed: number; base: string; cloud: string; vein: string; fine: string; bold: number; thin: number; clouds: number; sharp: number; cells?: number };
/** Marble: cloudy stone, a few bold veins that branch, and a web of fine ones. Veins sit where bent noise crosses zero. */
function marble(o: Marble) {
  const a = noise(o.seed), b = noise(o.seed + 1), c = noise(o.seed + 2), base = hex(o.base), cloud = hex(o.cloud), vein = hex(o.vein), fine = hex(o.fine), k = o.cells ?? 2;
  return (x: number, y: number): Rgb => {
    const wx = layers(a, x, y, 3, 5), wy = layers(b, x, y, 3, 5), bx = x + wx * 0.16, by = y + wy * 0.16;
    const field = layers(c, bx + by * 1, by, k, 4, 0.45), second = layers(a, bx, by + bx * 1, k + 2, 5, 0.55), web = layers(b, x + wx * 0.07, y + wy * 0.07, 7, 4, 0.6);
    const where = smooth(-0.12, 0.3, layers(b, x, y, 2, 3)), thick = 0.4 + 1.1 * clamp(layers(c, x, y, 5, 2) + 0.5);
    const line = (v: number, w: number) => Math.exp(-Math.abs(v) / w);
    const strong = (line(field, 0.011 * thick * o.sharp) * 0.95 + line(field, 0.07) * 0.28) * (0.25 + 0.75 * where) * o.bold;
    const small = (line(second, 0.007 * o.sharp) * 0.7 + line(second, 0.035) * 0.16) * (1 - where * 0.5) * o.thin + line(web, 0.008) * 0.22 * o.thin;
    let col = mix(base, cloud, clamp((layers(a, bx, by, 3, 6, 0.55) + 0.35) * o.clouds));
    col = mix(col, fine, clamp(small)); col = mix(col, vein, clamp(strong));
    const grain = (n1(x, y) - 0.5) * 3;
    return [col[0] + grain, col[1] + grain, col[2] + grain];
  };
}
const speck = noise(99);
const n1 = (x: number, y: number) => speck(x * 200, y * 200, 200) * 0.5 + 0.5;

type Wood = { seed: number; early: string; late: string; pore: string; rings: number; pores: number; wave: number; fibre: number; streak?: string };
/** Wood, with the grain running up the picture: a slanted cut through yearly rings, long fibres and open pores. */
function wood(o: Wood) {
  const a = noise(o.seed), b = noise(o.seed + 1), c = noise(o.seed + 2), early = hex(o.early), late = hex(o.late), pore = hex(o.pore), streak = o.streak ? hex(o.streak) : late;
  return (x: number, y: number): Rgb => {
    // Rings: distance from a centre line that wanders, cut at a shallow angle, so they open into long arches.
    const wander = layers(a, x * 1, y, 2, 3) * o.wave, across = x + wander * 0.09 + layers(b, x, y, 4, 2) * 0.012;
    const arch = Math.sin(across * Math.PI * 2) * 0.5 + layers(c, x, y, 1, 2) * 0.55 * o.wave, ring = arch * o.rings + layers(a, x, y, 3, 4) * 0.5, f = ring - Math.floor(ring);
    const late1 = smooth(0.35, 0.93, f) * (1 - smooth(0.95, 1, f));
    const fibre = b(x * 180, y * 6, 180) * 0.5 + c(x * 320, y * 12, 320) * 0.5;
    const open = smooth(0.52, 0.8, c(x * 230, y * 18, 230) * 0.6 + a(x * 230 + 0.5, y * 9, 230) * 0.6) * (0.35 + 0.65 * (1 - late1));
    let col = mix(early, late, clamp(late1 * 0.72 + layers(b, x, y, 2, 3) * 0.28 + 0.06));
    col = mix(col, streak, clamp(layers(c, x + 0.3, y, 2, 3) * 0.7));
    col = mix(col, pore, clamp(open * o.pores + Math.max(0, -fibre) * o.fibre));
    const lift = Math.max(0, fibre) * 14 * o.fibre;
    return [col[0] + lift, col[1] + lift, col[2] + lift * 0.8];
  };
}
/** Mother-of-pearl: pale layers whose edges catch pink, green and blue. */
function pearl(seed: number) {
  const a = noise(seed), b = noise(seed + 1);
  return (x: number, y: number): Rgb => {
    const wx = layers(a, x, y, 5, 4) * 0.12, wy = layers(b, x, y, 5, 4) * 0.12, h = layers(a, x + wx, y + wy, 6, 5, 0.55) * 7 + layers(b, x + wy, y, 2, 3) * 2;
    const tone = 224 + layers(b, x + wx, y + wy, 6, 4) * 26, ridge = Math.abs(((h * 1.6) % 1 + 1) % 1 - 0.5) * 10;
    return [tone + Math.cos(h * 2.1) * 7 + ridge, tone + Math.cos(h * 2.1 + 2.2) * 6 + ridge, tone + Math.cos(h * 2.1 + 4.2) * 8 + ridge + 1];
  };
}

/** Colours along a line from 0 to 1. */
const ramp = (stops: [number, string][]) => { const list = stops.map(([at, c]) => [at, hex(c)] as const); return (v: number): Rgb => { const t = clamp(v); let i = 0; while (i < list.length - 2 && t > list[i + 1]![0]) i++; const [a, x] = list[i]!, [b, y] = list[i + 1]!; return mix(x, y, clamp((t - a) / (b - a))); }; };
/** Agate and onyx: thin layers laid down one on another round a few centres, so cut stone shows rings of bands. */
function banded(o: { seed: number; colours: [number, string][]; bands: number; bend: number; cells?: number; haze?: number }) {
  const a = noise(o.seed), b = noise(o.seed + 1), c = noise(o.seed + 2), at = ramp(o.colours), k = o.cells ?? 2;
  return (x: number, y: number): Rgb => {
    const wx = layers(a, x, y, 4, 4) * 0.06 * o.bend, wy = layers(b, x, y, 4, 4) * 0.06 * o.bend, field = layers(c, x + wx, y + wy, k, 3, 0.42), h = field * o.bands;
    const thick = 0.5 + 0.5 * Math.sin(h * 6.283 + 1.5 * Math.sin(h * 2.1)), thin = 0.5 + 0.5 * Math.sin(h * 6.283 * 4.3 + 0.8), fine = 0.5 + 0.5 * Math.sin(h * 6.283 * 11);
    const v = thick * 0.6 + thin * 0.27 * (0.4 + 0.6 * thick) + fine * 0.07 + layers(b, x, y, 3, 5) * (o.haze ?? 0.25), grain = (n1(x, y) - 0.5) * 3, col = at(v);
    return [col[0] + grain, col[1] + grain, col[2] + grain];
  };
}
/** A coloured stone: clouds of deeper and paler colour, with faint veils and needles, as in a stone that was never glass. */
function cloudy(o: { seed: number; deep: string; body: string; pale: string; veil: number; needles?: number }) {
  const a = noise(o.seed), b = noise(o.seed + 1), c = noise(o.seed + 2), deep = hex(o.deep), body = hex(o.body), pale = hex(o.pale);
  return (x: number, y: number): Rgb => {
    const wx = layers(a, x, y, 3, 5) * 0.2, wy = layers(b, x, y, 3, 5) * 0.2, cloud = layers(c, x + wx, y + wy, 2, 5, 0.55), veil = Math.exp(-Math.abs(layers(a, x + wy, y + wx, 4, 4, 0.5)) / 0.03) * smooth(-0.1, 0.35, layers(b, x, y, 3, 2));
    const needle = o.needles ? smooth(0.4, 0.8, b(x * 120, y * 8, 120) * 0.8 + 0.2 * c(x * 60, y * 60, 60)) * o.needles : 0;
    let col = mix(body, deep, smooth(-0.3, 0.45, cloud)); col = mix(col, pale, clamp(smooth(0.05, 0.6, -cloud) * 0.3 + veil * o.veil + needle));
    const grain = (n1(x, y) - 0.5) * 3;
    return [col[0] + grain, col[1] + grain, col[2] + grain];
  };
}
/** Tiger's eye: silky fibres in wavy layers of gold and brown. */
function tiger(seed: number) {
  const a = noise(seed), b = noise(seed + 1), c = noise(seed + 2), at = ramp([[0, '#1d0c04'], [0.35, '#4d260c'], [0.6, '#7d450f'], [0.82, '#b87a22'], [1, '#d9a546']]);
  return (x: number, y: number): Rgb => {
    const h = y * 6 + layers(a, x, y, 2, 3) * 1.3 + layers(b, x, y, 6, 2) * 0.22, layer = 0.5 + 0.5 * Math.sin(h * 6.283), thin = 0.5 + 0.5 * Math.sin(h * 6.283 * 3 + 2), silk = b(x * 200, y * 14, 200) * 0.5 + c(x * 90, y * 10, 90) * 0.5;
    return at(layer * 0.55 + thin * 0.2 + silk * 0.16 + 0.08);
  };
}

const PICTURES: Record<string, Record<string, (x: number, y: number) => Rgb>> = {
  marble: {
    white: marble({ seed: 11, base: '#f3f4f3', cloud: '#dfe3e5', vein: '#7f8a92', fine: '#a9b2b8', bold: 0.85, thin: 0.75, clouds: 0.8, sharp: 1 }),
    black: marble({ seed: 23, base: '#15181b', cloud: '#22272b', vein: '#eef0ee', fine: '#9aa2a6', bold: 0.95, thin: 0.55, clouds: 0.8, sharp: 0.8 }),
    pale: marble({ seed: 37, base: '#d9dcdc', cloud: '#c3c9cb', vein: '#8f999f', fine: '#aab2b6', bold: 0.55, thin: 0.6, clouds: 0.9, sharp: 1.4 }),
    blue: marble({ seed: 41, base: '#75858f', cloud: '#5f707b', vein: '#cfd8dc', fine: '#93a2ab', bold: 0.5, thin: 0.6, clouds: 1, sharp: 1.2 }),
    green: marble({ seed: 53, base: '#3e6257', cloud: '#2b4a41', vein: '#c9d8cf', fine: '#7f9f91', bold: 0.6, thin: 0.7, clouds: 1, sharp: 1 }),
  },
  wooden: {
    box: wood({ seed: 61, early: '#ecd6a2', late: '#dcbf84', pore: '#c4a266', rings: 5, pores: 0.12, wave: 0.7, fibre: 0.35 }),
    ebony: wood({ seed: 71, early: '#2b221f', late: '#191312', pore: '#0c0908', rings: 5, pores: 0.6, wave: 0.6, fibre: 0.5, streak: '#3a2c26' }),
    maple: wood({ seed: 83, early: '#e0bd8a', late: '#cfa56e', pore: '#b98d57', rings: 6, pores: 0.18, wave: 1, fibre: 0.4 }),
    walnut: wood({ seed: 97, early: '#7a5337', late: '#55361f', pore: '#2c1a0f', rings: 6, pores: 0.65, wave: 1.1, fibre: 0.55, streak: '#4a2e20' }),
    cherry: wood({ seed: 103, early: '#a9603a', late: '#8c4727', pore: '#6b3219', rings: 5, pores: 0.25, wave: 1, fibre: 0.4 }),
  },
  'precious-stones': {
    pearl: pearl(131),
// the pieces
    moonstone: cloudy({ seed: 131, deep: '#bccad9', body: '#e2e8ee', pale: '#fdfaf4', veil: 0.55 }),
    onyx: banded({ seed: 149, colours: [[0, '#141418'], [0.55, '#1c1c21'], [0.82, '#2a2a30'], [0.95, '#5a5860'], [1, '#a19da4']], bands: 1.6, bend: 1, haze: 0.2 }),
    ruby: cloudy({ seed: 157, deep: '#38010b', body: '#7a0617', pale: '#cf4258', veil: 0.5, needles: 0.16 }),
    emerald: cloudy({ seed: 163, deep: '#02301f', body: '#064632', pale: '#4fae84', veil: 0.6 }),
    amethyst: banded({ seed: 173, colours: [[0, '#1f0d3d'], [0.4, '#34175f'], [0.75, '#4b2580'], [1, '#8a68b8']], bands: 1.1, bend: 1.2, haze: 0.45 }),
    tiger: tiger(181),
    // the board
    ivory: banded({ seed: 191, colours: [[0, '#b79f7b'], [0.3, '#cdb995'], [0.65, '#ddcfb3'], [1, '#ece3d0']], bands: 1.5, bend: 1, haze: 0.5 }),
    agate: banded({ seed: 199, colours: [[0, '#4b474e'], [0.35, '#5a555d'], [0.7, '#69636c'], [0.93, '#7b747d'], [1, '#968e96']], bands: 1.9, bend: 1.1, haze: 0.3 }),
  },
};

for (const [theme, pictures] of Object.entries(PICTURES)) {
  if (process.argv[2] && process.argv[2] !== theme) continue;
  const dir = new URL(`../themes/${theme}/textures/`, import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  await Promise.all(Object.entries(pictures).map(async ([name, draw]) => {
    const px = new Uint8ClampedArray(SIZE * SIZE * 3);
    for (let y = 0, i = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) for (const v of draw(x / SIZE, y / SIZE)) px[i++] = v;
    const picture = () => sharp(px, { raw: { width: SIZE, height: SIZE, channels: 3 } });
    const [large, small] = await Promise.all([picture().webp({ quality: 82, effort: 6 }).toFile(`${dir}${name}.webp`), picture().resize(512).webp({ quality: 80, effort: 6 }).toFile(`${dir}${name}.small.webp`)]);
    console.log(`${theme}/${name}: ${(large.size / 1024).toFixed(0)} KB, small ${(small.size / 1024).toFixed(0)} KB`);
  }));
}
