import { TradeTape } from './trades.ts';

/**
 * A copy of a day's whole state that shares nothing which can change, so either copy can go on without the other.
 * Things that point to one another still do in the copy. Frozen objects never change, so both copies keep the one.
 */
export function copyState<T extends object>(root: T): T {
  const copies = new Map<object, object>();
  const copy = (from: unknown): unknown => {
    if (typeof from === 'function') throw new TypeError('A day holds a function, and a function cannot be copied');
    if (typeof from !== 'object' || from === null || Object.isFrozen(from)) return from;
    const known = copies.get(from);
    if (known) return known;
    if (from instanceof TradeTape || from instanceof Float64Array || from instanceof Int32Array) return keep(from, from.slice());
    if (Array.isArray(from)) {
      const to = keep(from, from.slice()) as unknown[];
      for (let i = 0; i < to.length; i++) if (typeof to[i] === 'object' || typeof to[i] === 'function') to[i] = copy(to[i]);
      return to;
    }
    if (from instanceof Map) {
      const to = keep(from, new Map<unknown, unknown>());
      for (const [key, value] of from) to.set(copy(key), copy(value));
      return to;
    }
    if (from instanceof Set) {
      const to = keep(from, new Set<unknown>());
      for (const value of from) to.add(copy(value));
      return to;
    }
    const kind = Object.getPrototypeOf(from) as object | null;
    const to = keep(from, kind === Object.prototype ? { ...from } : Object.assign(Object.create(kind) as object, from)) as Record<string, unknown>;
    for (const key of Object.keys(to)) if (typeof to[key] === 'object' || typeof to[key] === 'function') to[key] = copy(to[key]);
    return to;
  };
  const keep = <C extends object>(from: object, to: C): C => { copies.set(from, to); return to; };
  return copy(root) as T;
}

/** Marks settings as never changing, all the way down. */
export function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(freeze); }
  return value;
}
