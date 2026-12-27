import type { Fill } from '../contract/broker.ts';
import type { Time } from '../contract/feed.ts';
import type { Met, Other } from '../contract/xray.ts';

/** Fills of one order within this many seconds are one trade to a reader. */
const ONE = 60;
export interface Taken { order: number; time: Time; to: Time; instrument: string; side: Fill['side']; qty: number; px: number; worth: number; from: { kind: Other; qty: number; knew?: Time }[] }
/** The visitor's fills as they would tell of them, with everyone who took a part of each. The largest part comes first. */
export function taken(fills: readonly Fill[], met: readonly Met[]): Taken[] {
  const out: Taken[] = [];
  fills.forEach((f, i) => {
    const m = met[i];
    if (!m) return;
    const last = out.findLast((t) => t.order === f.order), one = last && f.time - last.to <= ONE ? last : undefined, t = one ?? { order: f.order, time: f.time, to: f.time, instrument: f.instrument, side: f.side, qty: 0, px: 0, worth: 0, from: [] };
    if (!one) out.push(t);
    const qty = t.qty + f.qty, part = t.from.find((x) => x.kind === m.kind);
    t.px = (t.px * t.qty + f.px * f.qty) / qty;
    t.worth = (t.worth * t.qty + m.worth * f.qty) / qty;
    t.qty = qty;
    t.to = f.time;
    if (part) { part.qty += f.qty; if (m.knew !== undefined) part.knew ??= m.knew; } else t.from.push({ kind: m.kind, qty: f.qty, ...(m.knew === undefined ? {} : { knew: m.knew }) });
  });
  for (const t of out) t.from.sort((a, b) => b.qty - a.qty);
  return out;
}

/** The least points that keep the shape of a line: its ends, and the lowest and the highest of each stretch. */
export function thin<T extends readonly [number, number]>(line: readonly T[], most = 240): T[] {
  if (line.length <= most) return [...line];
  const out: T[] = [], by = line.length / (most / 2);
  for (let i = 0; i < most / 2; i++) {
    const part = line.slice(Math.floor(i * by), Math.floor((i + 1) * by)), low = part.reduce((a, b) => (b[1] < a[1] ? b : a)), high = part.reduce((a, b) => (b[1] > a[1] ? b : a));
    out.push(...(low === high ? [low] : low[0] <= high[0] ? [low, high] : [high, low]));
  }
  const first = line[0]!, last = line.at(-1)!;
  return [...(out[0] === first ? [] : [first]), ...out, ...(out.at(-1) === last ? [] : [last])];
}
