/**
 * Links. The part of an address after `#s=` holds a floor, a body and, if there is one, its 8-bit brain. A link is
 * somebody else's input, so the reader checks every count and every index, and refuses with one plain sentence.
 */
import { brainSize, type SmallBrain } from './brain.ts';
import { frameOf, PROBLEMS, problemsWith, type Body, type Problem } from './body.ts';
import type { Floor, FloorKind } from './ground.ts';
import { SPEC } from './spec.ts';

export const LINK_VERSION = 1;
export type LinkBrain = { kind: 'network' | 'one-layer' } & SmallBrain;
export interface Shared { floor: Floor; points: Body['points']; springs: Body['springs']; brain: LinkBrain | null }

export const REFUSALS = {
  empty: 'This link holds no creature.',
  letters: 'This link has characters in it that a link never has.',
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

export function writeLink({ floor, points, springs, brain }: Shared): string {
  const problems = problemsWith({ points, springs });
  if (problems.length) throw new Error(PROBLEMS[problems[0]!]);
  if (!floorFrom(numberOf(floor))) throw new Error('A link holds a tilt in whole degrees.');
  const muscles = new Uint8Array(Math.ceil(springs.length / 8));
  springs.forEach((s, i) => { if (s[2]) muscles[i >> 3]! |= 1 << (i & 7); });
  const bytes = [LINK_VERSION, numberOf(floor), points.length, ...points.map(([x, y]) => (x << 4) | y), springs.length, ...springs.map(([a, b]) => (a << 4) | b), ...muscles];
  if (!brain) return `#s=${toText(Uint8Array.from([...bytes, 0]))}`;
  const scale = new DataView(new ArrayBuffer(4));
  scale.setFloat32(0, brain.scale, true);
  return `#s=${toText(Uint8Array.from([...bytes, brain.kind === 'network' ? 1 : 2, ...new Uint8Array(scale.buffer), ...brain.bytes.map((n) => n)].map((n) => n & 255)))}`;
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
  if (left() < 2) return no('short');
  const floor = floorFrom(bytes[at++]!);
  if (!floor) return no('floor');
  const many = bytes[at++]!;
  if (many < fewestPoints || many > mostPoints) return no('points');
  if (left() < many + 1) return no('short');
  const points = Array.from({ length: many }, () => { const n = bytes[at++]!; return [n >> 4, n & 15] as const; });
  const joins = bytes[at++]!, flags = Math.ceil(joins / 8);
  if (joins > mostSprings) return no('springs');
  if (left() < joins + flags + 1) return no('short');
  const ends = Array.from({ length: joins }, () => bytes[at++]!), bits = bytes.subarray(at, at + flags);
  at += flags;
  if (joins % 8 && bits[flags - 1]! >> (joins % 8)) return no('spare-bits');
  const springs = ends.map((n, i) => [n >> 4, n & 15, ((bits[i >> 3]! >> (i & 7)) & 1) as 0 | 1] as const);
  const problems = problemsWith({ points, springs });
  if (problems.length) return no(problems[0]!);
  const which = bytes[at++]!;
  if (which > 2) return no('brain');
  if (which === 0) return left() ? no('long') : { ok: true, shared: { floor, points, springs, brain: null } };
  const kind = which === 1 ? 'network' : 'one-layer', size = brainSize(kind, frameOf({ v: 1, id: 'link', name: 'Shared creature', points, springs }));
  if (left() < 4 + size) return no('short');
  if (left() > 4 + size) return no('long');
  const scale = new DataView(bytes.buffer, bytes.byteOffset + at, 4).getFloat32(0, true);
  // The largest brain ever trained here had numbers near 10. A thousand times that still cannot overflow.
  if (!(scale >= 0 && scale <= 100)) return no('scale');
  const numbers = Int8Array.from(bytes.subarray(at + 4));
  if (numbers.includes(-128)) return no('value');
  return { ok: true, shared: { floor, points, springs, brain: { kind, scale, bytes: numbers } } };
}
