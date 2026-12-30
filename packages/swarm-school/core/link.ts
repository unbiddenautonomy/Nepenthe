/**
 * Links. The part of an address after `#s=` holds a floor, a body and, if there is one, its 8-bit brain. A link is
 * somebody else's input, so the reader checks every count and every index, and refuses with one plain sentence.
 */
import { sensesOf, weightsIn, type SmallBrain } from './brain.ts';
import { frameOf, PROBLEMS, problemsWith, type Body, type Problem } from './body.ts';
import type { Floor, FloorKind } from './ground.ts';
import { SPEC } from './spec.ts';
import { alike, DIALS, HOME, STOPS, STRENGTH, TURNS, type Dials, type Limits } from './world.ts';

/** Raised when a brain of before would not work any more. This one is of the room in which a leg can have a knee and an ankle. */
export const LINK_VERSION = 7;
export type LinkBrain = { kind: 'network' | 'one-layer' } & SmallBrain;
export interface Shared { floor: Floor; points: Body['points']; springs: Body['springs']; /** What each point weighs, if anybody said so. */ mass?: Body['mass']; brain: LinkBrain | null; limits: Limits; /** One strength for each muscle, or null when all are whole. */ pull: Float32Array | null; /** Whether it sees what stands in its way. */ sees?: boolean }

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
  weightless: 'A part of the creature in this link weighs nothing.',
  dial: 'This link turns a dial further than it goes.',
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
/** The dials of the lesson take half a byte each. A link holds them only if one of them was turned. */
const TURNED_BYTES = Math.ceil(TURNS.length / 2);
function dialBytes(limits: Limits): number[] {
  const at = TURNS.map((dial) => (DIALS[dial] as readonly number[]).indexOf(limits[dial])); if (at.includes(-1)) throw new Error('A link holds only what the dials can say.');
  return Array.from({ length: TURNED_BYTES }, (_, i) => at[2 * i]! | ((at[2 * i + 1] ?? 0) << 4));
}
function dialsFrom(bytes: Uint8Array): Partial<Dials> | null {
  const at = [...bytes].flatMap((byte) => [byte & 15, byte >> 4]), turned = TURNS.map((dial, i) => [dial, DIALS[dial][at[i]!]] as const);
  return turned.some(([, stop]) => stop === undefined) || at.slice(TURNS.length).some((n) => n) ? null : Object.fromEntries(turned);
}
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
  let held = bytes.reduce((sum, byte, i) => sum | (byte << (8 * i)), 0); const limits: Record<string, unknown> = { ...HOME };
  for (const [name, bits] of WORLD) {
    const at = held & ((1 << bits) - 1); held >>= bits;
    if (name === 'flat') { if (at !== FLAT) return 'dimensions'; } else if (name === 'shoves') limits[name] = at === 1; else if (at < STOPS[name].length) limits[name] = STOPS[name][at]; else return 'world';
  }
  return held ? 'world' : (limits as unknown as Limits);
}
/** The byte behind the body: the kind of its brain, or 0 for none, and these if the creature sees what stands in its way, if a byte for the weight of each point comes next, or if the dials of its lesson come after that. */
const KINDS = [null, 'network', 'one-layer'] as const, SEES = 8, WEIGHED = 16, TURNED = 32;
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

export function writeLink({ floor, points, springs, mass, brain, limits = HOME, pull = null, sees = false }: Pick<Shared, 'floor' | 'points' | 'springs' | 'brain'> & Partial<Shared>): string {
  const problems = problemsWith({ points, springs });
  if (problems.length) throw new Error(PROBLEMS[problems[0]!]);
  if (!floorFrom(numberOf(floor))) throw new Error('A link holds a tilt in whole degrees.');
  const muscles = new Uint8Array(Math.ceil(springs.length / 4));
  let m = 0;
  springs.forEach((s, i) => { if (s[2]) muscles[i >> 2]! |= (1 + STRENGTHS.indexOf((pull?.[m++] ?? STRENGTH.whole) as 1)) << (2 * (i & 3)); });
  const bytes = [LINK_VERSION, ...worldBytes(limits), numberOf(floor), points.length, ...points.map(([x, y]) => (x << 4) | y), springs.length, ...springs.flatMap(([a, b]) => [a, b]), ...muscles];
  const turned = !alike(limits, HOME, TURNS), more = (sees ? SEES : 0) + (mass ? WEIGHED : 0) + (turned ? TURNED : 0), weights = [...(mass ?? []), ...(turned ? dialBytes(limits) : [])]; if (!brain) return `#s=${toText(Uint8Array.from([...bytes, more, ...weights]))}`;
  const reals = (numbers: ArrayLike<number>) => { const view = new DataView(new ArrayBuffer(4 * numbers.length)); for (let i = 0; i < numbers.length; i++) view.setFloat32(4 * i, numbers[i]!, true); return new Uint8Array(view.buffer); };
  return `#s=${toText(Uint8Array.from([...bytes, KINDS.indexOf(brain.kind) + more, ...weights, ...reals([brain.scale]), ...brain.bytes, ...reals(brain.senses)], (n) => n & 255))}`;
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
  if (bytes[0] !== LINK_VERSION) return no('version');
  let at = 1;
  const { fewestPoints, mostPoints, mostSprings } = SPEC.body, left = () => bytes.length - at;
  if (left() < WORLD_BYTES) return no('short');
  const limits = worldFrom(bytes.subarray(at, at += WORLD_BYTES)); if (typeof limits === 'string') return no(limits);
  if (left() < 2) return no('short');
  const floor = floorFrom(bytes[at++]!);
  if (!floor) return no('floor');
  const many = bytes[at++]!;
  if (many < fewestPoints || many > mostPoints) return no('points');
  if (left() < many + 1) return no('short');
  const points = Array.from({ length: many }, () => { const n = bytes[at++]!; return [n >> 4, n & 15] as const; });
  const joins = bytes[at++]!, flags = Math.ceil(joins / 4);
  if (joins > mostSprings) return no('springs');
  if (left() < 2 * joins + flags + 1) return no('short');
  const ends = Array.from({ length: joins }, () => [bytes[at++]!, bytes[at++]!] as const), bits = bytes.subarray(at, at + flags);
  at += flags;
  if (joins % 4 && bits[flags - 1]! >> (2 * (joins % 4))) return no('spare-bits');
  const kinds = ends.map((_, i) => (bits[i >> 2]! >> (2 * (i & 3))) & 3), springs = ends.map(([a, b], i) => [a, b, (kinds[i] ? 1 : 0) as 0 | 1] as const);
  const pull = kinds.some((k) => k > 1) ? Float32Array.from(kinds.filter((k) => k), (k) => STRENGTHS[k - 1]!) : null;
  const problems = problemsWith({ points, springs });
  if (problems.length) return no(problems[0]!);
  const which = bytes[at++]!, sees = (which & SEES) > 0, weighed = (which & WEIGHED) > 0, turned = (which & TURNED) > 0, kind = KINDS[which % SEES];
  if (kind === undefined || which >= 2 * TURNED) return no('brain');
  if (weighed && left() < many) return no('short');
  const mass = weighed ? [...bytes.subarray(at, at += many)] : undefined;
  if (mass?.includes(0)) return no('weightless');
  if (turned && left() < TURNED_BYTES) return no('short');
  const dials = turned ? dialsFrom(bytes.subarray(at, at += TURNED_BYTES)) : {};
  if (!dials) return no('dial');
  const shared = { floor, points, springs, ...(mass && { mass }), limits: { ...limits, ...dials }, pull, sees };
  if (!kind) return left() ? no('long') : { ok: true, shared: { ...shared, brain: null } };
  const frame = frameOf({ v: 1, id: 'link', name: 'Shared creature', ...shared }, [], sees), size = weightsIn(kind, frame), senses = sensesOf(frame), long = 4 + size + 8 * senses;
  if (left() < long) return no('short');
  if (left() > long) return no('long');
  const view = new DataView(bytes.buffer, bytes.byteOffset + at, long), scale = view.getFloat32(0, true);
  // The largest brain ever trained here had numbers near 10. A thousand times that still cannot overflow.
  if (!(scale >= 0 && scale <= 100)) return no('scale');
  const numbers = Int8Array.from(bytes.subarray(at + 4, at + 4 + size));
  if (numbers.includes(-128)) return no('value');
  const scales = Float32Array.from({ length: 2 * senses }, (_, i) => view.getFloat32(4 + size + 4 * i, true));
  if (!scales.every((n, i) => (i < senses ? Math.abs(n) <= 1000 : n > 0 && n <= 1000))) return no('scale');
  return { ok: true, shared: { ...shared, brain: { kind, scale, bytes: numbers, senses: scales } } };
}
