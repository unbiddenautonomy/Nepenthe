/** Alerts: what the visitor wants to be told of, and the bell that knows when it has come about. */
import type { Headline, Paise, Print, Time } from '../contract/feed.ts';
import { holds, readCondition, said, scanAt, written, everyOf, kindOf, type Condition, type Value, type Write } from './screen.ts';

export type Awaits =
  /** A trade at a price or beyond it. */
  | { of: 'price'; id: string; px: Paise; way: 'up' | 'down' }
  /** Something becoming true of one name. */
  | { of: 'reading'; id: string; when: Condition }
  /** A line of the wire about one name, or any line at all when no name is given. */
  | { of: 'news'; id?: string; /** Only what the exchange publishes. */ only?: 'filing' }
  /** Another name joining a scan, which is kept as the one word a pane keeps it by. */
  | { of: 'scan'; scan: string };
export interface Alert { key: string; on: Awaits; /** Rings every time, and not only the first. */ again?: true; /** Put to rest, by the visitor or because it has rung. */ rests?: true; /** When it last rang. */ rang?: Time }
/** One time that an alert rang. Names in `text` stand in braces. */
export interface Ring { key: string; time: Time; text: string; id?: string; /** The line of the wire that rang it. */ line?: number }
export const MOST_ALERTS = 50;

/** Which side of a price the market has to come from, or nothing when it is there already. */
export const wayTo = (px: Paise, last: Paise): 'up' | 'down' | undefined => (px > last ? 'up' : px < last ? 'down' : undefined);
/** Two alerts that wait for the same thing. */
export const alike = (a: Awaits, b: Awaits): boolean => JSON.stringify(a) === JSON.stringify(b);

/** What an alert waits for, in a few words. The name it is on stands beside it. */
export function awaited(on: Awaits, w: Write): string {
  switch (on.of) {
    case 'price': return `${on.way === 'up' ? 'Up to' : 'Down to'} ₹${w.rupees(on.px / 100)}`;
    case 'reading': return said(on.when, w);
    case 'news': return on.only ? 'A notice from the exchange' : 'Any line of the wire';
    case 'scan': return `A name joins ${scanAt(on.scan).name}`;
  }
}

/** A price that is hovering about a level is not news each time. It has to go this far back first, as a share of the level. */
const BACK = 0.002;
/** Market seconds before the same alert rings again, and before it speaks again of one name that comes and goes on a scan. */
const REST = 300, LEFT = 1800;
interface Memory { on: Awaits; /** Whether what it waits for is so. Not known yet when it is missing. */ so?: boolean | undefined; /** Nothing before this can ring it. */ since: Time; rang: Time; /** The last line of the wire it has read. */ line: number; /** Names that are on its scan, and when each was last there. */ names?: Map<string, Time> }

/**
 * It is told of trades, lines and readings, and answers with what rings. What is already so when an alert is set does not ring it: a
 * visitor can see that for themselves. Nothing here knows the time except by being told.
 */
export class Bell {
  private readonly known = new Map<string, Memory>();
  private alerts: readonly Alert[] = [];
  /** Where each name was last seen. */
  private readonly last = new Map<string, Paise>();

  /** The alerts as they are now. One that is new, changed or woken starts from this moment. */
  set(alerts: readonly Alert[], now: Time, lastLine: number): void {
    this.alerts = alerts.filter((a) => !a.rests);
    const awake = new Map(this.alerts.map((a) => [a.key, a]));
    for (const [key, m] of this.known) { const a = awake.get(key); if (!a || !alike(a.on, m.on)) this.known.delete(key); }
    for (const [key, { on }] of awake) if (!this.known.has(key)) this.known.set(key, { on, since: now, rang: -Infinity, line: lastLine, ...(on.of === 'price' && this.last.has(on.id) ? { so: beyond(on, this.last.get(on.id)!) >= 0 } : {}) });
  }

  /** Where a name stands before any trade is told of it. */
  stands(id: string, px: Paise): void { this.last.set(id, px); for (const m of this.known.values()) if (m.on.of === 'price' && m.on.id === id) m.so ??= beyond(m.on, px) >= 0; }

  /** Trades of one name, the oldest first. An index has none, and its level comes as one. */
  trades(id: string, prints: readonly Pick<Print, 'time' | 'px'>[], w: Write): Ring[] {
    const out: Ring[] = [];
    if (prints.length) this.last.set(id, prints.at(-1)!.px);
    for (const a of this.alerts) {
      const { on } = a, m = this.known.get(a.key)!;
      if (on.of !== 'price' || on.id !== id) continue;
      for (const { time, px } of prints) {
        const off = beyond(on, px);
        if (time <= m.since) continue;
        if (off < 0) { if (-off >= on.px * BACK) m.so = false; continue; }
        if (m.so !== false) { m.so = true; continue; }
        m.so = true;
        if (!a.again && m.rang > -Infinity) continue;
        m.rang = time;
        out.push({ key: a.key, time, id, text: `{${id}} ${on.way === 'up' ? 'rose' : 'fell'} to your alert at ₹${w.rupees(on.px / 100)}.` });
      }
    }
    return out;
  }

  /** Lines of the wire, the oldest first. */
  news(lines: readonly Headline[]): Ring[] {
    const out: Ring[] = [];
    for (const a of this.alerts) {
      const { on } = a, m = this.known.get(a.key)!;
      if (on.of !== 'news') continue;
      for (const h of lines) {
        if (h.id <= m.line) continue;
        m.line = h.id;
        if ((on.id !== undefined && h.instrument !== on.id) || (on.only && h.source !== on.only) || (!a.again && m.rang > -Infinity)) continue;
        m.rang = h.time;
        out.push({ key: a.key, time: h.time, text: h.text, line: h.id, ...(h.instrument ? { id: h.instrument } : {}) });
      }
    }
    return out;
  }

  /** Reads what the other alerts wait for, as soon as the past that they need is here. `on` gives the names of a scan. What cannot be said yet, such as a gap before the open, is not so. */
  look(now: Time, valueOf: (id: string) => Value, here: (on: Extract<Awaits, { of: 'reading' | 'scan' }>) => boolean, on: (scan: string) => readonly string[], w: Write): Ring[] {
    const out: Ring[] = [];
    for (const a of this.alerts) {
      const m = this.known.get(a.key)!;
      if (a.on.of === 'reading') {
        const { id, when } = a.on, value = valueOf(id);
        if (!here(a.on)) continue;
        const so = holds(when, value) ?? false, was = m.so;
        m.so = so;
        if (!so || was !== false || now - m.rang < REST || (!a.again && m.rang > -Infinity)) continue;
        m.rang = now;
        out.push({ key: a.key, time: now, id, text: `{${id}}: ${tells(when, value, w)}.` });
      } else if (a.on.of === 'scan') {
        if (!here(a.on)) continue;
        const ids = on(a.on.scan), { names } = m;
        const fresh = names ? ids.filter((id) => now - (names.get(id) ?? -Infinity) > LEFT) : [];
        m.names = new Map([...names ?? [], ...ids.map((id): [string, Time] => [id, now])]);
        if (!fresh.length || (!a.again && m.rang > -Infinity)) continue;
        m.rang = now;
        out.push({ key: a.key, time: now, text: `${several(fresh)} joined ${scanAt(a.on.scan).name}.`, id: fresh[0]! });
      }
    }
    return out;
  }
}
/** How far a price is past the one that is awaited. */
const beyond = (on: Extract<Awaits, { of: 'price' }>, px: Paise): number => (px - on.px) * (on.way === 'up' ? 1 : -1);
/** The names that joined at once: all of a few, or the first of many. */
const several = (ids: readonly string[]): string => (ids.length === 1 ? `{${ids[0]}}` : ids.length <= 3 ? `${ids.slice(0, -1).map((id) => `{${id}}`).join(', ')} and {${ids.at(-1)}}` : `{${ids[0]}}, {${ids[1]}} and ${ids.length - 2} more`);
/** What came about, with the number that the reading stands at now. */
function tells(c: Condition, value: Value, w: Write): string {
  const now = value(c.left, 0, everyOf(c)), words = said(c, w).replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase());
  return now === undefined ? words : `${words}, now ${written(kindOf(c.left), now, w)}`;
}

type Loose = Record<string, unknown>;
const thing = (x: unknown): Loose => (typeof x === 'object' && x !== null && !Array.isArray(x) ? x as Loose : {}), NAME = /^[A-Z0-9][A-Z0-9&-]{0,23}$/, text = (x: unknown, shape: RegExp): string | undefined => (typeof x === 'string' && shape.test(x) ? x : undefined);
function readAwaits(x: unknown): Awaits | undefined {
  const o = thing(x), id = text(o['id'], NAME);
  switch (o['of']) {
    case 'price': { const { px, way } = o; return id && typeof px === 'number' && Number.isSafeInteger(px) && px > 0 && (way === 'up' || way === 'down') ? { of: 'price', id, px, way } : undefined; }
    case 'reading': { const when = readCondition(o['when']); return id && when ? { of: 'reading', id, when } : undefined; }
    case 'news': return { of: 'news', ...(id ? { id } : {}), ...(o['only'] === 'filing' ? { only: 'filing' as const } : {}) };
    case 'scan': { const scan = text(o['scan'], /^\+?[\p{L}\p{N}][\p{L}\p{M}\p{N}_ ,&'’().-]{0,47}$/u); return scan ? { of: 'scan', scan } : undefined; }
    default: return undefined;
  }
}
export function readAlerts(x: unknown): Alert[] {
  const seen = new Set<string>();
  return (Array.isArray(x) ? x : []).slice(0, MOST_ALERTS).flatMap((a): Alert[] => {
    const o = thing(a), key = text(o['key'], /^[a-z0-9-]{1,40}$/), on = readAwaits(o['on']), { rang } = o;
    if (!key || !on || seen.has(key)) return [];
    seen.add(key);
    return [{ key, on, ...(o['again'] === true ? { again: true as const } : {}), ...(o['rests'] === true ? { rests: true as const } : {}), ...(typeof rang === 'number' && Number.isFinite(rang) ? { rang } : {}) }];
  });
}
