/**
 * An episode to an address and back. The part of an address after `#e=` holds the lesson, the layout, the method, the
 * noise seed and everything the visitor did, so it plays the same episode on any device. A link is somebody else's
 * input: every field is checked against its limits, and anything else is refused with one plain sentence.
 */
import { bytesFrom, textFrom } from './bytes.ts';
import { LESSONS, METHODS, SPEC, STEPS, type Lesson, type Method } from './spec.ts';
import { asPart, PARTS, type Change } from './task.ts';

export const LINK_VERSION = 1, MOST_CHANGES = 40;

/** The changes of an episode as things that were done. A thing that was carried by hand is one of them, however many moves it was held for: its place at each of those moves in a row, without turning. */
export function deeds(changes: readonly Change[]): Change[][] {
  const all: Change[][] = [];
  for (const c of changes) {
    const deed = all.at(-1), last = deed?.at(-1);
    if (deed && last && deed.length <= LONGEST && c.present && last.present && c.body === last.body && c.move === last.move + 1 && c.cos === last.cos && c.sin === last.sin) deed.push(c); else all.push([c]);
  }
  return all;
}

/** The visitor chose another method, or another number of steps, before a move. */
export interface Switch { move: number; method: Method; steps: number }
export interface Episode {
  lesson: Lesson; layout: number; method: Method;
  steps: number; carries: number; seed: number;
  changes: Change[]; switches: Switch[];
}

export const REFUSALS = {
  empty: 'This link holds no episode.',
  letters: 'This link has characters in it that a link never has.',
  version: 'This link was made by a different version of the room.',
  short: 'This link was cut short.',
  long: 'This link has something extra on the end.',
  steps: 'This link asks for a number of steps that its method does not have.',
  carries: 'This link carries out more of each plan than a plan holds.',
  layout: 'This link names a layout the room does not have.',
  many: 'This link holds more changes than the room keeps.',
  order: 'The changes in this link are out of order.',
  move: 'This link changes something after the episode is over.',
  body: 'This link moves something that is not on this table.',
  away: 'This link takes away something that has to stay.',
  direction: 'The spoon in this link points nowhere.',
} as const satisfies Record<string, string>;
export type Refusal = keyof typeof REFUSALS;
export type Read = { ok: true; episode: Episode } | { ok: false; why: Refusal; says: string };

const DIAL = [1, 2, 4, 8, 16, 100], MOVED = ['thali', 'spoon', 'tumbler'] as const, SWITCHED = 3, CARRIED = 8, HEAD = 12, EACH = 12, PLACE = 4, LONGEST = 255;
const legal = (method: Method, steps: number | undefined): steps is number => steps !== undefined && (STEPS[method] as readonly number[]).includes(steps);
/** Two bits for the method and three for the steps. */
const chosen = (method: Method, steps: number) => METHODS.indexOf(method) | (DIAL.indexOf(steps) << 2);

export function writeLink(e: Episode): string {
  const things = [...deeds(e.changes).map(([c, ...on]) => ({ at: c!.move, change: c!, on })), ...e.switches.map((s) => ({ at: s.move, change: s, on: [] as Change[] }))].sort((a, b) => a.at - b.at);
  if (things.length > MOST_CHANGES) throw new Error(REFUSALS.many);
  const bytes = new Uint8Array(HEAD + things.reduce((sum, { on }) => sum + EACH + PLACE * on.length, 0)), view = new DataView(bytes.buffer);
  bytes[0] = LINK_VERSION; bytes[1] = LESSONS.indexOf(e.lesson) | (chosen(e.method, e.steps) << 2); bytes[2] = e.carries;
  view.setUint32(3, e.layout); view.setUint32(7, e.seed); bytes[11] = things.length;
  let o = HEAD;
  for (const { at, change, on } of things) {
    view.setUint16(o, at);
    if ('method' in change) { bytes[o + 2] = SWITCHED; bytes[o + 11] = chosen(change.method, change.steps); o += EACH; continue; }
    bytes[o + 2] = MOVED.indexOf(change.body) | (change.present ? 4 : 0) | (on.length ? CARRIED : 0); bytes[o + 11] = on.length;
    for (const [k, v] of [change.x, change.y, (change.cos + 1) / 2, (change.sin + 1) / 2].entries()) view.setUint16(o + 3 + 2 * k, asPart(v));
    o += EACH;
    for (const { x, y } of on) { view.setUint16(o, asPart(x)); view.setUint16(o + 2, asPart(y)); o += PLACE; }
  }
  return `#e=${textFrom(bytes)}`;
}

/** Reads what follows the `#` of an address. */
export function readLink(hash: string): Read {
  const no = (why: Refusal): Read => ({ ok: false, why, says: REFUSALS[why] });
  const text = hash.trim().replace(/^#?e=/, '').replace(/=+$/, '');
  if (!text || text === '#') return no('empty');
  const bytes = bytesFrom(text);
  if (!bytes) return no('letters');
  // No whole number of bytes ends one letter into a group of four.
  if (text.length % 4 === 1) return no('short');
  if (bytes[0] !== LINK_VERSION) return no('version');
  if (bytes.length < HEAD) return no('short');
  const view = new DataView(bytes.buffer), pick = (byte: number) => ({ method: METHODS[byte & 3]!, steps: byte >> 2 < DIAL.length ? DIAL[byte >> 2] : undefined });
  const lesson = LESSONS[bytes[1]! & 3]!, { method, steps } = pick(bytes[1]! >> 2), carries = bytes[2]!, layout = view.getUint32(3), seed = view.getUint32(7), many = bytes[11]!;
  if (!legal(method, steps)) return no('steps');
  if (carries < 1 || carries > SPEC.policy.plans) return no('carries');
  if (layout >= SPEC.sets.end) return no('layout');
  if (many > MOST_CHANGES) return no('many');
  const changes: Change[] = [], switches: Switch[] = [];
  let before = 0, o = HEAD;
  for (let i = 0; i < many; i++, o += EACH) {
    if (bytes.length < o + EACH) return no('short');
    const move = view.getUint16(o), kind = bytes[o + 2]!, share = (k: number) => view.getUint16(o + 3 + 2 * k) / PARTS;
    if (move < before) return no('order');
    if (move >= SPEC.time.moves) return no('move');
    before = move;
    if (kind === SWITCHED) {
      const to = pick(bytes[o + 11]!);
      if (!legal(to.method, to.steps)) return no('steps');
      switches.push({ move, method: to.method, steps: to.steps });
      continue;
    }
    const body = MOVED[kind & 3], here = (kind & 4) !== 0, on = kind & CARRIED ? bytes[o + 11]! : 0;
    if (!body || kind > 14 || ((kind & CARRIED) !== 0 && !(here && on)) || (body === 'spoon' && (lesson === 'A' || lesson === 'B'))) return no('body');
    if (!here && body !== 'tumbler') return no('away');
    const cos = share(2) * 2 - 1, sin = share(3) * 2 - 1, size = cos * cos + sin * sin;
    if (here && (size < 0.98 || size > 1.02)) return no('direction');
    if (changes.length && changes.at(-1)!.move > move) return no('order');
    changes.push(here ? { move, body, present: true, x: share(0), y: share(1), cos, sin } : { move, body, present: false, x: 0, y: 0, cos: 1, sin: 0 });
    if (bytes.length < o + EACH + PLACE * on) return no('short');
    if (move + on >= SPEC.time.moves) return no('move');
    for (let k = 1; k <= on; k++, o += PLACE) changes.push({ move: move + k, body, present: true, x: view.getUint16(o + EACH) / PARTS, y: view.getUint16(o + EACH + 2) / PARTS, cos, sin });
  }
  if (bytes.length > o) return no('long');
  return { ok: true, episode: { lesson, layout, method, steps, carries, seed, changes, switches } };
}
