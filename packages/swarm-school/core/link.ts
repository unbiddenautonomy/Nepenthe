/**
 * Links. The part of an address after `#s=` holds a floor, a body and, if there is one, its 8-bit brain. A link is
 * somebody else's input, so the reader checks every count and every index, and refuses with one plain sentence.
 */
import { sensesOf, unscaled, weightsIn, type SmallBrain } from './brain.ts';
import { frameOf, PROBLEMS, problemsWith, type Body, type Problem } from './body.ts';
import type { Floor, FloorKind } from './ground.ts';
import { SPEC } from './spec.ts';
import { FREE, isFree, STOPS, STRENGTH, type Limits } from './world.ts';

/**
 * A creature in a free world, with all of its muscles whole, needs only the shorter of the two. The other says what it
 * lives under. Links of the first and the third version still open: their brains took every sense as it came.
 */
export const LINK_VERSION = 4, LIMITED_VERSION = 5;
const OLD = { 1: LINK_VERSION, 3: LIMITED_VERSION } as const;
export type LinkBrain = { kind: 'network' | 'one-layer' } & SmallBrain;
export interface Shared { floor: Floor; points: Body['points']; springs: Body['springs']; brain: LinkBrain | null; limits: Limits; /** One strength for each muscle, or null when all are whole. */ pull: Float32Array | null; /** Whether it has to eat, and whether it sees what stands in its way. */ eats?: boolean; sees?: boolean }

export const REFUSALS = {
  empty: 'This link holds no creature.',
  letters: 'This link has characters in it that a link never has.',
  dimensions: 'This link holds a creature with a depth, and this room is flat.',
  world: 'This link names a world that the room does not have.',
  version: 'This link was made by a different version of the room.',
  short: 'This link was cut short.',
  long: 'This link has something extra on the end.',
  floor: 'This link names a floor the room does not have.',
  brain: 'This link names a kind of brain the room does not know.',
  scale: 'The brain in this link has a broken scale.',
  value: 'The brain in this link has a broken number.',
  'spare-bits': 'The list of muscles in this link is damaged.',
  ...PROBLEMS,
} as const satisfies Record<Problem, string> & Record<string, string>;
export type Refusal = keyof typeof REFUSALS;
export type Read = { ok: true; shared: Shared } | { ok: false; why: Refusal; says: string };

/** One byte a floor. A tilt is LEVEL and its whole degrees. */
const NUMBERED: readonly FloorKind[] = ['flat', 'steps', 'gap', 'ice'], LEVEL = 32;
const numberOf = ({ kind, degrees = 0 }: Floor) => (kind === 'tilt' ? LEVEL + degrees : NUMBERED.indexOf(kind));
function floorFrom(n: number): Floor | null {
  if (Math.abs(n - LEVEL) <= SPEC.floor.steepest) return { kind: 'tilt', degrees: n - LEVEL };
  const kind = NUMBERED[n];
  return kind ? { kind } : null;
}

/**
 * What a creature lives under takes three bytes, and each of these a few bits of them, from the lowest up: the stop of
 * each bar, one bit for shoves, and the number of dimensions.
 */
const WORLD = [['energy', 3], ['weight', 3], ['fragility', 2], ['air', 3], ['joints', 2], ['grip', 2], ['shoves', 1], ['flat', 2]] as const, WORLD_BYTES = 3, FLAT = 2;
function worldBytes(limits: Limits): number[] {
  let held = 0, bit = 0;
  for (const [name, bits] of WORLD) {
    const at = name === 'flat' ? FLAT : name === 'shoves' ? Number(limits.shoves) : (STOPS[name] as readonly unknown[]).indexOf(limits[name]);
    if (at < 0) throw new Error('A link holds only what the bars can say.');
    held |= at << bit; bit += bits;
  }
  return Array.from({ length: WORLD_BYTES }, (_, i) => (held >> (8 * i)) & 255);
}
function worldFrom(bytes: Uint8Array): Limits | Refusal {
  let held = bytes.reduce((sum, byte, i) => sum | (byte << (8 * i)), 0); const limits: Record<string, unknown> = {};
  for (const [name, bits] of WORLD) {
    const at = held & ((1 << bits) - 1); held >>= bits;
    if (name === 'flat') { if (at !== FLAT) return 'dimensions'; } else if (name === 'shoves') limits[name] = at === 1; else if (at < STOPS[name].length) limits[name] = STOPS[name][at]; else return 'world';
  }
  return held ? 'world' : (limits as unknown as Limits);
}
/** The byte in front of the brain: its kind, or 0 for none, and these if the creature has to eat or sees what stands in its way. */
const KINDS = [null, 'network', 'one-layer'] as const, EATS = 4, SEES = 8;
/** In two bits: a plain spring, then a muscle that is whole, weak or slack. */
const STRENGTHS = [STRENGTH.whole, STRENGTH.weak, STRENGTH.slack] as const;

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function toText(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    for (let k = 0; k < Math.min(4, bytes.length - i + 1); k++) text += LETTERS[(n >> (18 - 6 * k)) & 63]!;
  }
  return text;
}
function toBytes(text: string): Uint8Array | null {
  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4));
  let held = 0, bits = 0, at = 0;
  for (const letter of text) {
    const n = LETTERS.indexOf(letter);
    if (n < 0) return null;
    held = ((held << 6) | n) & 0xffff; bits += 6;
    if (bits >= 8) { bits -= 8; bytes[at++] = (held >> bits) & 255; }
  }
  return bytes;
}

export function writeLink({ floor, points, springs, brain, limits = FREE, pull = null, eats = false, sees = false }: Pick<Shared, 'floor' | 'points' | 'springs' | 'brain'> & Partial<Shared>): string {
  const problems = problemsWith({ points, springs });
  if (problems.length) throw new Error(PROBLEMS[problems[0]!]);
  if (!floorFrom(numberOf(floor))) throw new Error('A link holds a tilt in whole degrees.');
  const free = isFree(limits) && !pull, wide = free ? 1 : 2, muscles = new Uint8Array(Math.ceil((springs.length * wide) / 8));
  let m = 0;
  springs.forEach((s, i) => { if (s[2]) muscles[(i * wide) >> 3]! |= (free ? 1 : 1 + STRENGTHS.indexOf((pull?.[m++] ?? STRENGTH.whole) as 1)) << ((i * wide) & 7); });
  const bytes = [...(free ? [LINK_VERSION] : [LIMITED_VERSION, ...worldBytes(limits)]), numberOf(floor), points.length, ...points.map(([x, y]) => (x << 4) | y), springs.length, ...springs.map(([a, b]) => (a << 4) | b), ...muscles];
  const senses = (eats ? EATS : 0) + (sees ? SEES : 0); if (!brain) return `#s=${toText(Uint8Array.from([...bytes, senses]))}`;
  const reals = (numbers: ArrayLike<number>) => { const view = new DataView(new ArrayBuffer(4 * numbers.length)); for (let i = 0; i < numbers.length; i++) view.setFloat32(4 * i, numbers[i]!, true); return new Uint8Array(view.buffer); };
  return `#s=${toText(Uint8Array.from([...bytes, KINDS.indexOf(brain.kind) + senses, ...reals([brain.scale]), ...brain.bytes, ...reals(brain.senses)], (n) => n & 255))}`;
}

/** Reads what follows the `#` of an address. */
export function readLink(hash: string): Read {
  const no = (why: Refusal): Read => ({ ok: false, why, says: REFUSALS[why] });
  const text = hash.trim().replace(/^#?s=/, '').replace(/=+$/, '');
  if (!text) return no('empty');
  const bytes = toBytes(text);
  if (!bytes) return no('letters');
  // No whole number of bytes ends one letter into a group of four.
  if (text.length % 4 === 1) return no('short');
  const old = OLD[bytes[0] as 1] as number | undefined, version = old ?? bytes[0], limited = version === LIMITED_VERSION, wide = limited ? 2 : 1;
  if (!limited && version !== LINK_VERSION) return no('version');
  let at = 1, limits = FREE;
  const { fewestPoints, mostPoints, mostSprings } = SPEC.body, left = () => bytes.length - at;
  if (limited) {
    if (left() < WORLD_BYTES) return no('short');
    const read = worldFrom(bytes.subarray(at, at += WORLD_BYTES)); if (typeof read === 'string') return no(read);
    limits = read;
  }
  if (left() < 2) return no('short');
  const floor = floorFrom(bytes[at++]!);
  if (!floor) return no('floor');
  const many = bytes[at++]!;
  if (many < fewestPoints || many > mostPoints) return no('points');
  if (left() < many + 1) return no('short');
  const points = Array.from({ length: many }, () => { const n = bytes[at++]!; return [n >> 4, n & 15] as const; });
  const joins = bytes[at++]!, flags = Math.ceil((joins * wide) / 8);
  if (joins > mostSprings) return no('springs');
  if (left() < joins + flags + 1) return no('short');
  const ends = Array.from({ length: joins }, () => bytes[at++]!), bits = bytes.subarray(at, at + flags);
  at += flags;
  if ((joins * wide) % 8 && bits[flags - 1]! >> ((joins * wide) % 8)) return no('spare-bits');
  const kinds = ends.map((_, i) => (bits[(i * wide) >> 3]! >> ((i * wide) & 7)) & (limited ? 3 : 1)), springs = ends.map((n, i) => [n >> 4, n & 15, (kinds[i] ? 1 : 0) as 0 | 1] as const);
  const pull = kinds.some((k) => k > 1) ? Float32Array.from(kinds.filter((k) => k), (k) => STRENGTHS[k - 1]!) : null;
  const problems = problemsWith({ points, springs });
  if (problems.length) return no(problems[0]!);
  const which = bytes[at++]!, eats = (which & EATS) > 0, sees = (which & SEES) > 0, kind = KINDS[which % EATS];
  if (kind === undefined || which >= 2 * SEES) return no('brain');
  if (!kind) return left() ? no('long') : { ok: true, shared: { floor, points, springs, brain: null, limits, pull, eats, sees } };
  const frame = frameOf({ v: 1, id: 'link', name: 'Shared creature', points, springs }, [], eats, sees), size = weightsIn(kind, frame), senses = sensesOf(frame), long = 4 + size + (old ? 0 : 8 * senses);
  if (left() < long) return no('short');
  if (left() > long) return no('long');
  const view = new DataView(bytes.buffer, bytes.byteOffset + at, long), scale = view.getFloat32(0, true);
  // The largest brain ever trained here had numbers near 10. A thousand times that still cannot overflow.
  if (!(scale >= 0 && scale <= 100)) return no('scale');
  const numbers = Int8Array.from(bytes.subarray(at + 4, at + 4 + size));
  if (numbers.includes(-128)) return no('value');
  const scales = old ? unscaled(new Float32Array(0), frame) : Float32Array.from({ length: 2 * senses }, (_, i) => view.getFloat32(4 + size + 4 * i, true));
  if (!scales.every((n, i) => (i < senses ? Math.abs(n) <= 1000 : n > 0 && n <= 1000))) return no('scale');
  return { ok: true, shared: { floor, points, springs, brain: { kind, scale, bytes: numbers, senses: scales }, limits, pull, eats, sees } };
}
