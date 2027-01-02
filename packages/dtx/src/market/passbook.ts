import { COMPANIES, tradingDay, type Day } from '@nepenthe/market-core';
import type { Book, Exits, Hold, Passbook } from '../contract/broker.ts';
import type { Paise } from '../contract/feed.ts';

/** Rupees a paper account begins with. */
export const START: Paise = 1_000_000_00;
/** More than anyone could have made here, so a file that says so was not written by this desk. */
const MOST = 1e15;

/** Where free play opens: the session, the account it opens with, and the last session of that account when this one follows it. */
export interface Going { date: Day; book: Book; from?: Day }

/** The latest session, or the one after the last that this account was in. Nobody goes back to a day they have seen the end of. */
export function goingOn(today: Day, passbook: Passbook | undefined): Going {
  const latest = tradingDay(tradingDay(today, 1), -1);
  if (!passbook) return { date: latest, book: { cash: START, holds: [] } };
  const { date, done, morning, now } = passbook, at = date > latest ? date : latest;
  // A day that was broken off begins again from its own morning.
  if (date === at && !done) return { date, book: morning };
  return { date: date === at ? tradingDay(date, 1) : at, book: now, from: date };
}

type Loose = Record<string, unknown>;
const thing = (x: unknown): Loose | undefined => (typeof x === 'object' && x !== null && !Array.isArray(x) ? x as Loose : undefined), whole = (x: unknown, least: number): x is number => Number.isInteger(x) && (x as number) >= least && (x as number) <= MOST;
function readHold(x: unknown): Hold | undefined {
  const { instrument, qty, cost, exits } = thing(x) ?? {}, e = thing(exits) ?? {};
  if (!COMPANIES.some((c) => c.id === instrument) || !whole(qty, 1) || !whole(cost, 1)) return undefined;
  const kept: Exits = Object.fromEntries((['stop', 'target', 'trail'] as const).flatMap((k) => (whole(e[k], 1) ? [[k, e[k]]] : [])));
  return { instrument: instrument as string, qty, cost, ...(Object.keys(kept).length ? { exits: kept } : {}) };
}
function readBook(x: unknown): Book | undefined {
  const { cash, holds } = thing(x) ?? {};
  if (!whole(cash, -MOST) || !Array.isArray(holds)) return undefined;
  const all = holds.map(readHold);
  return all.every((h) => h !== undefined) && new Set(all.map((h) => h.instrument)).size === all.length ? { cash, holds: all } : undefined;
}
/** What a device kept may be anything. An account is taken whole or not at all, because half of one is somebody else's. */
export function readPassbook(x: unknown): Passbook | undefined {
  const { date, done, morning, now } = thing(x) ?? {}, before = readBook(morning), after = readBook(now);
  if (typeof date !== 'string' || !before || !after) return undefined;
  try { if (tradingDay(tradingDay(date, 1), -1) !== date) return undefined; } catch { return undefined; }
  return { date, done: done === true, morning: before, now: after };
}
