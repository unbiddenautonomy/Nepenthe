/**
 * What a good player sees at a glance and a network of this size has to be told: which rolls hit, how strong a block is,
 * and how easily a trapped checker gets away. Every count is a whole number, and 30 stands for one, as in net.ts.
 */
import { BAR } from './backgammon.ts';

/** Each side has this many. The one after both says that the sides have passed each other. */
export const PER_SIDE = 22, SEEN = 2 * PER_SIDE + 1;
const ALL = 0xffffff;

const ones = (v: number) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };
const highest = (v: number) => 31 - Math.clz32(v);
/** One side's points as the other side counts them. */
const TURNED = Uint8Array.from({ length: 256 }, (_, v) => { let r = 0; for (let k = 0; k < 8; k++) if ((v >> k) & 1) r |= 128 >> k; return r; });
const turn = (m: number) => (TURNED[m & 255]! << 16) | (TURNED[(m >> 8) & 255]! << 8) | TURNED[(m >> 16) & 255]!;

/**
 * For every way the next twelve points can be blocked (bit k is the point k + 1 ahead), what a lone checker does with
 * the 36 rolls: how far it gets in all, in tens of pips, and how many rolls take it at least seven pips away.
 */
const TRAVEL = new Uint8Array(4096), LEAP = new Uint8Array(4096);
for (let blocked = 0; blocked < 4096; blocked++) {
  const open = (d: number) => d > 12 || !((blocked >> (d - 1)) & 1);
  let sum = 0, away = 0;
  for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) {
    let d = 0;
    if (a === b) while (d < 4 * a && open(d + a)) d += a;
    else if (open(a) || open(b)) d = open(a + b) ? a + b : open(b) ? b : a;
    sum += (a === b ? 1 : 2) * d;
    if (d >= 7) away += a === b ? 1 : 2;
  }
  TRAVEL[blocked] = sum / 10; LEAP[blocked] = away;
}
/** The twelve points ahead of place `p`, nearest first. */
const ahead = (walls: number, p: number) => { const w = (p >= 12 ? walls >> (p - 12) : walls << (12 - p)) & 4095; return (TURNED[w & 255]! << 4) | (TURNED[w >> 8]! >> 4); };

/** A side in brief, with a bit for each place. */
type Side = { any: number; made: number; lone: number; bar: number; back: number; next: number; pips: number };
const brief = (): Side => ({ any: 0, made: 0, lone: 0, bar: 0, back: -1, next: -1, pips: 0 });
function look(b: Int8Array, base: number, s: Side) {
  let any = 0, made = 0, pips = 0;
  for (let i = 0; i < 24; i++) { const c = b[base + i]!; if (c) { any |= 1 << i; if (c > 1) made |= 1 << i; pips += c * (i + 1); } }
  s.bar = b[base + BAR]!;
  s.made = made; s.lone = any & ~made; s.pips = pips + 25 * s.bar;
  s.any = s.bar ? any | (1 << BAR) : any;
  s.back = s.any ? highest(s.any) : -1;
  const rest = s.any & ~(1 << s.back);
  s.next = s.back >= 0 && rest ? highest(rest) : -1;
}

const one = new Int32Array(7);
let shots = 0, loss = 0, twice = 0;
const count = (hit: number, weight: number) => { if (!hit) return; shots += weight; loss += weight * (highest(hit) + 1); if (hit & (hit - 1)) twice += weight; };
/** Goes through the 36 rolls of one side: how many hit, what they cost the other side, and how many hit two checkers. */
function threats(from: Side, walls: number, targets: number) {
  shots = loss = twice = 0;
  if (!targets) return;
  const open = ~walls & ALL, rest = from.any & ALL;
  for (let d = 1; d <= 6; d++) one[d] = (from.bar ? 1 << (24 - d) : rest >> d) & open;
  for (let p = 1; p <= 6; p++) {
    const first = one[p]!;
    if (from.bar < 2) {
      let hit = first;
      if (first) for (let k = 0, at = from.bar ? rest | first : first; k < 3; k++) { at = (at >> p) & open; hit |= at; }
      count(hit & targets, 1);
    } else count(first & targets, 1);
    for (let q = p + 1; q <= 6; q++) {
      const second = one[q]!;
      let hit = first | second;
      if (!from.bar) hit |= ((first >> q) | (second >> p)) & open;
      else if (from.bar === 1) hit |= ((first ? (rest | first) >> q : 0) | (second ? (rest | second) >> p : 0)) & open;
      count(hit & targets, 2);
    }
  }
}
/** What side `a` threatens and how well it holds side `d`. */
function study(b: Int8Array, base: number, a: Side, d: Side, out: Int32Array, o: number) {
  threats(a, turn(d.made), turn(d.lone));
  out[o] = shots; out[o + 1] = (loss / 24) | 0; out[o + 2] = twice;
  // How the other side's last checkers can run, and how one sent to the bar could.
  const mine = turn(a.made), last = ahead(mine, d.back), fresh = ahead(mine, BAR);
  out[o + 3] = TRAVEL[last]!; out[o + 4] = LEAP[last]!; out[o + 5] = d.next > 0 ? TRAVEL[ahead(mine, d.next)]! : 29;
  out[o + 6] = TRAVEL[fresh]!; out[o + 7] = LEAP[fresh]!;
  let least = 36;
  for (let p = 14; p <= BAR; p++) least = Math.min(least, LEAP[ahead(mine, p)]!);
  out[o + 8] = least;
  // The longest wall in its way, and the most points held out of any six.
  const wall = mine & ((1 << d.back) - 1);
  let run = 0, most = 0;
  for (let r = wall; r; r &= r >> 1) run++;
  for (let i = 0; i < 19; i++) most = Math.max(most, ones((wall >> i) & 63));
  for (let k = 0; k < 4; k++) out[o + 9 + k] = run >= k + 3 ? 30 : 0;
  out[o + 13] = most * 5;
  const home = ones(a.made & 63);
  out[o + 14] = home * 5;
  out[o + 15] = d.bar === 0 ? 0 : d.bar === 1 ? home * home : 36 - (6 - home) * (6 - home);
  let behind = b[base + BAR]!, spare = 0;
  for (let i = Math.max(0, 24 - d.back); i < 24; i++) behind += b[base + i]!;
  for (let i = 6; i < 18; i++) spare += b[base + i]! * (i - 5);
  const anchors = a.made >> 18;
  out[o + 16] = behind * 2; out[o + 17] = (a.pips / 5) | 0;
  out[o + 18] = anchors ? 30 : 0; out[o + 19] = anchors ? (6 - highest(anchors & -anchors)) * 5 : 0;
  out[o + 20] = Math.min(spare >> 1, 40); out[o + 21] = Math.min(ones(a.lone) * 6, 36);
}

const me = brief(), them = brief();
/** Fills `out` with what there is to see for the side to move, then for the other. */
export function see(b: Int8Array, from: number, side: number, out: Int32Array) {
  const mine = from + side * 25, theirs = from + 25 - side * 25;
  look(b, mine, me); look(b, theirs, them);
  if (me.back + them.back >= 23 && me.back >= 0 && them.back >= 0) { study(b, mine, me, them, out, 0); study(b, theirs, them, me, out, PER_SIDE); out[2 * PER_SIDE] = 0; return; }
  out.fill(0); out[17] = (me.pips / 5) | 0; out[PER_SIDE + 17] = (them.pips / 5) | 0; out[2 * PER_SIDE] = 30;
}
