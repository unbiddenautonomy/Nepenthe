/**
 * An episode to an address and back, on any of the room's tables. The part of an address after `#e=` holds the table,
 * the layout, the method, the noise seed and everything the visitor did, so it plays the same episode on any device. A
 * link is somebody else's input: every field is checked against its limits, and anything else is refused with one plain
 * sentence. Links from before the big tables are of version 1, and `core/link.ts` still reads them.
 */
import { bytesFrom, textFrom } from '../bytes.ts';
import { MOST_CHANGES, readLink as readFirst, REFUSALS, type Refusal } from '../link.ts';
import { METHODS, SPEC, STEPS, type Method } from '../spec.ts';
import { asPart, PARTS } from '../task.ts';
import { limitOf, PROBLEMS, sideOf, spareOf, startOf, type Change } from './game.ts';
import type { Episode, Switch } from './run.ts';
import { HEAD, here } from './world.ts';

const VERSION = 2, DIAL = [1, 2, 4, 8, 16, 100], SWITCHED = 0, PRESENT = 1, AWAY = 2, CARRIED = 3, START = 13, EACH = 12, PLACE = 4, LONGEST = 255;
export type Read = { ok: true; episode: Episode } | { ok: false; why: Refusal; says: string };

/** The changes of an episode as things that were done. A thing that was carried by hand is one of them, however many moves it was held for: its place at each of those moves in a row, without turning. */
export function deeds(changes: readonly Change[]): Change[][] {
  const all: Change[][] = [];
  for (const c of changes) {
    const deed = all.at(-1), last = deed?.at(-1);
    if (deed && last && deed.length <= LONGEST && c.present && last.present && c.thing === last.thing && c.move === last.move + 1 && c.cos === last.cos && c.sin === last.sin) deed.push(c); else all.push([c]);
  }
  return all;
}
const legal = (method: Method | undefined, steps: number | undefined): boolean => method !== undefined && steps !== undefined && (STEPS[method] as readonly number[]).includes(steps);
/** Two bits for the method and three for the steps. */
const chosen = (method: Method, steps: number) => METHODS.indexOf(method) | (DIAL.indexOf(steps) << 2);

export function writeLink(e: Episode): string {
  const things = [...deeds(e.changes).map(([c, ...on]) => ({ at: c!.move, change: c!, on })), ...e.switches.map((s) => ({ at: s.move, change: s, on: [] as Change[] }))].sort((a, b) => a.at - b.at), side = sideOf(e.problem);
  if (things.length > MOST_CHANGES) throw new Error(REFUSALS.many);
  const bytes = new Uint8Array(START + things.reduce((sum, { on }) => sum + EACH + PLACE * on.length, 0)), view = new DataView(bytes.buffer);
  bytes[0] = VERSION; bytes[1] = PROBLEMS.indexOf(e.problem); bytes[2] = chosen(e.method, e.steps); bytes[3] = e.carries; view.setUint32(4, e.layout); view.setUint32(8, e.seed); bytes[12] = things.length;
  let o = START;
  for (const { at, change, on } of things) {
    view.setUint16(o, at);
    if ('method' in change) { bytes[o + 2] = SWITCHED; bytes[o + 3] = chosen(change.method, change.steps); o += EACH; continue; }
    // How the thing lies takes what is left of the twelve bytes, so a carry says how long it was in the byte after its number.
    bytes[o + 2] = (!change.present ? AWAY : on.length ? CARRIED : PRESENT) | (change.thing << 2); bytes[o + 3] = on.length;
    for (const [k, v] of [change.x / side, change.y / side, (change.cos + 1) / 2, (change.sin + 1) / 2].entries()) view.setUint16(o + 4 + 2 * k, asPart(v));
    o += EACH;
    for (const { x, y } of on) { view.setUint16(o, asPart(x / side)); view.setUint16(o + 2, asPart(y / side)); o += PLACE; }
  }
  return `#e=${textFrom(bytes)}`;
}

/** Reads what follows the `#` of an address. */
export function readLink(hash: string): Read {
  const no = (why: Refusal): Read => ({ ok: false, why, says: REFUSALS[why] }), text = hash.trim().replace(/^#?e=/, '').replace(/=+$/, '');
  if (!text || text === '#') return no('empty');
  const bytes = bytesFrom(text);
  if (!bytes) return no('letters');
  if (bytes[0] !== VERSION || text.length % 4 === 1) {
    const first = readFirst(hash); if (!first.ok) return first;
    const { lesson, changes, ...rest } = first.episode, slot = { thali: 0, spoon: 1, tumbler: 2 };
    return { ok: true, episode: { ...rest, problem: lesson, changes: changes.map(({ body, ...c }) => ({ ...c, thing: slot[body] })) } };
  }
  if (bytes.length < START) return no('short');
  const view = new DataView(bytes.buffer), pick = (byte: number) => ({ method: METHODS[byte & 3]!, steps: DIAL[byte >> 2]! });
  const problem = PROBLEMS[bytes[1]!], { method, steps } = pick(bytes[2]!), carries = bytes[3]!, layout = view.getUint32(4), seed = view.getUint32(8), many = bytes[12]!;
  if (!problem) return no('layout');
  if (!legal(method, steps)) return no('steps');
  if (carries < 1 || carries > SPEC.policy.plans) return no('carries');
  if (layout >= SPEC.sets.end) return no('layout');
  if (many > MOST_CHANGES) return no('many');
  const changes: Change[] = [], switches: Switch[] = [], side = sideOf(problem), table = many ? startOf(problem, layout) : null, spare = table ? spareOf(table) : 0, limit = table ? limitOf(table) : 0;
  let before = 0, o = START;
  for (let i = 0; i < many; i++, o += EACH) {
    if (bytes.length < o + EACH) return no('short');
    const move = view.getUint16(o), what = bytes[o + 2]! & 3, thing = bytes[o + 2]! >> 2, on = what === CARRIED ? bytes[o + 3]! : 0, share = (k: number) => view.getUint16(o + 4 + 2 * k) / PARTS;
    if (move < before) return no('order');
    if (move >= limit) return no('move');
    before = move;
    if (what === SWITCHED) { const to = pick(bytes[o + 3]!); if (!legal(to.method, to.steps)) return no('steps'); switches.push({ move, ...to }); continue; }
    // A thing has to be one of this table's, and the spare tumbler is the only one that comes and goes.
    if (thing >= table![HEAD.things]! || (thing !== spare && !here(table!, thing)) || (what === CARRIED && !on)) return no('body');
    if (what === AWAY && thing !== spare) return no('away');
    const cos = share(2) * 2 - 1, sin = share(3) * 2 - 1, size = cos * cos + sin * sin;
    if (what !== AWAY && (size < 0.98 || size > 1.02)) return no('direction');
    if (changes.length && changes.at(-1)!.move > move) return no('order');
    changes.push(what !== AWAY ? { move, thing, present: true, x: share(0) * side, y: share(1) * side, cos, sin } : { move, thing, present: false, x: 0, y: 0, cos: 1, sin: 0 });
    if (bytes.length < o + EACH + PLACE * on) return no('short');
    if (move + on >= limit) return no('move');
    for (let k = 1; k <= on; k++, o += PLACE) changes.push({ move: move + k, thing, present: true, x: (view.getUint16(o + EACH) / PARTS) * side, y: (view.getUint16(o + EACH + 2) / PARTS) * side, cos, sin });
  }
  if (bytes.length > o) return no('long');
  return { ok: true, episode: { problem, layout, method, steps, carries, seed, changes, switches } };
}
export { MOST_CHANGES };
