import assert from 'node:assert/strict';
import test from 'node:test';
import type { Fill } from '../src/contract/broker.ts';
import type { Met } from '../src/contract/xray.ts';
import { callsAfter, type Guess } from '../src/desk/calls.ts';
import { taken, thin } from '../src/desk/taken.ts';
import { asMade, read } from '../src/desk/saved.ts';

test('guesses are counted by how sure the visitor was, and one that was let go is not counted', () => {
  const guesses: Guess[] = [{ at: 0, sure: true }, { at: 1, sure: false }, { sure: false }], answers = [{ id: 'a', right: 0, because: '' }, { id: 'b', right: 0, because: '' }, { id: 'c', right: 2, because: '' }];
  const once = callsAfter({ sure: [0, 0], guess: [0, 0] }, guesses, answers);
  assert.deepEqual(once, { sure: [1, 1], guess: [0, 1] });
  assert.deepEqual(callsAfter(once, [{ at: 1, sure: true }], answers), { sure: [1, 2], guess: [0, 1] });
});

test('the record comes back from the device as it was, and what cannot be is left out', () => {
  const made = asMade('RELIANCE'), kept = { ...made, calls: { sure: [3, 4] as [number, number], guess: [1, 5] as [number, number] } };
  assert.deepEqual(read(JSON.stringify(kept), 'RELIANCE').calls, kept.calls);
  assert.deepEqual(read(JSON.stringify({ ...made, calls: { sure: [5, 4], guess: ['1', null] } }), 'RELIANCE').calls, made.calls);
  assert.deepEqual(read(JSON.stringify({ ...made, calls: undefined }), 'RELIANCE').calls, made.calls);
});

test('the parts of one order read as one trade, with everyone who took some of it', () => {
  const fill = (order: number, time: number, qty: number, px: number): Fill => ({ id: time, order, time, instrument: 'TCS', side: 'buy', product: 'intraday', qty, px }) as unknown as Fill, met = (kind: Met['kind'], worth: number, knew?: number): Met => ({ kind, came: true, worth, alone: worth, ...(knew === undefined ? {} : { knew }) });
  const all = taken([fill(1, 100, 30, 1000), fill(1, 101, 70, 1010), fill(2, 110, 5, 1020), fill(1, 400, 10, 1030)], [met('maker', 990), met('early', 1000, 90), met('maker', 1000), met('trend', 1000)]);
  assert.deepEqual(all.map((t) => [t.order, t.qty]), [[1, 100], [2, 5], [1, 10]], 'a part that came much later is told of by itself');
  assert.equal(all[0]!.px, 1007);
  assert.equal(all[0]!.worth, 997);
  assert.deepEqual(all[0]!.from, [{ kind: 'early', qty: 70, knew: 90 }, { kind: 'maker', qty: 30 }]);
});

test('a line drawn with fewer points keeps its ends, its highest and its lowest', () => {
  const line = Array.from({ length: 5000 }, (_, i): [number, number] => [i, i === 1234 ? 99 : i === 4001 ? -99 : Math.sin(i / 50)]), few = thin(line, 100);
  assert.ok(few.length <= 102);
  assert.deepEqual([few[0], few.at(-1)], [line[0], line.at(-1)]);
  assert.ok(few.some(([, y]) => y === 99) && few.some(([, y]) => y === -99));
  assert.ok(few.every(([x], i) => i === 0 || x > few[i - 1]![0]));
});
