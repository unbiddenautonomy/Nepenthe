import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { beside, Hints, SEEN, type Doing, type Seen } from '../src/desk/first.ts';
import { read } from '../src/desk/saved.ts';

const idle: Doing = { first: true, ticket: false, sent: 0, filled: 0, holds: false, slowed: false };
/** Plays what the visitor does against the hints, one second at a time, remembering what was shown as the desk does. */
function visit(seen: Set<Seen>, steps: readonly [seconds: number, doing: Partial<Doing>][]): (string | undefined)[] {
  const hints = new Hints();
  let now = 0;
  return steps.map(([seconds, doing]) => { let on; for (let s = 0; s < seconds; s++) { on = hints.at(now += 1000, { ...idle, ...doing }, seen); if (on) seen.add(on); } return on; });
}

test('a first trade is led through by three hints, in their order', () => {
  const live = { first: false, sent: 1, filled: 1, holds: true };
  assert.deepEqual(visit(new Set(), [[90, {}], [30, { ticket: true }], [2, live], [15, live]]), ['keys', 'send', 'manage', undefined]);
});

test('a hint that fills a quiet moment waits for one, and makes way for what the visitor does', () => {
  const live = { first: false, sent: 1, filled: 1, holds: true }, seen = new Set<Seen>(['keys', 'send', 'manage']);
  assert.deepEqual(visit(seen, [[20, live], [10, live], [1, { ...live, slowed: true }], [14, live], [40, live]]), [undefined, 'lens', 'slow', 'slow', 'find']);
});

test('no hint is ever shown to a visitor who has met them all', () => {
  const doing = fc.record({ first: fc.boolean(), ticket: fc.boolean(), sent: fc.nat(3), filled: fc.nat(3), holds: fc.boolean(), slowed: fc.boolean() });
  fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 1, max: 40 }), doing), { maxLength: 12 }), (steps) => { assert.ok(visit(new Set(SEEN), steps).every((h) => h === undefined)); }));
});

test('whatever the visitor does, each hint comes at most once', () => {
  const doing = fc.record({ first: fc.boolean(), ticket: fc.boolean(), sent: fc.nat(3), filled: fc.nat(3), holds: fc.boolean(), slowed: fc.boolean() });
  fc.assert(fc.property(fc.array(doing, { maxLength: 200 }), (steps) => {
    const hints = new Hints(), seen = new Set<Seen>(), began: string[] = [];
    let on: string | undefined;
    steps.forEach((d, i) => { const next = hints.at(i * 1000, d, seen); if (next && next !== on) began.push(next); if (next) seen.add(next); on = next; });
    assert.equal(new Set(began).size, began.length, began.join());
  }));
});

test('a note stands beside its thing, covers none of it, and is whole on the page', () => {
  const page = { w: 1440, h: 900 }, box = fc.record({ left: fc.integer({ min: 0, max: 1300 }), top: fc.integer({ min: 0, max: 800 }), w: fc.integer({ min: 20, max: 600 }), h: fc.integer({ min: 20, max: 500 }) });
  fc.assert(fc.property(box, ({ left, top, w, h }) => {
    const at = { left, top, right: Math.min(page.w, left + w), bottom: Math.min(page.h, top + h) }, size = { w: 300, h: 90 }, { x, y, side, tip } = beside(at, size, page);
    assert.ok(x >= 0 && y >= 0 && x + size.w <= page.w && y + size.h <= page.h, `${x} ${y}`);
    if (side !== 'over') assert.ok(x >= at.right || x + size.w <= at.left || y >= at.bottom || y + size.h <= at.top, side);
    assert.ok(tip >= 0 && tip <= (side === 'left' || side === 'right' ? size.h : size.w));
  }));
});

test('what a visitor has met is kept, and anything else in its place is left out', () => {
  assert.deepEqual(read(null, 'RELIANCE').seen, []);
  assert.deepEqual(read('{"v":1,"seen":["find","start","nonsense",7]}', 'RELIANCE').seen, ['start', 'find']);
  assert.deepEqual(read('{"v":1,"seen":"start"}', 'RELIANCE').seen, []);
});
