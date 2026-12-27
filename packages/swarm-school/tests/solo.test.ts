import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf } from '../core/body.ts';
import { rest, stateSize, stride } from '../core/sim.ts';
import { nearest, placeOf } from '../room/solo.ts';
import { house } from '../zoo/house.ts';

test('a tap picks the creature whose body is nearest, and nothing where there is none', () => {
  const frame = frameOf(house[0]!), state = new Float32Array(stateSize(frame, 3));
  for (let i = 0; i < 3; i++) { rest(frame, state, i); for (let p = 0; p < frame.points; p++) state[i * stride(frame) + 4 * p]! += i; }
  // On the middle of a spring, which is far from both of its points.
  const [a, b] = [frame.a[0]!, frame.b[0]!], x = (frame.x[a]! + frame.x[b]!) / 2, y = (frame.y[a]! + frame.y[b]!) / 2;
  for (let i = 0; i < 3; i++) assert.equal(nearest(frame, state, x + i, y, 0.01), i);
  assert.equal(nearest(frame, state, x + 1, y + 1, 0.05), null);
});

test('places are counted from the front, the champion once', () => {
  const scores = Float32Array.of(3, 3, 5, -1, 4);
  assert.deepEqual(placeOf(scores, 2), { place: 1, of: 4, next: 4 });
  assert.deepEqual(placeOf(scores, 0), { place: 3, of: 4, next: 3 });
  assert.deepEqual(placeOf(scores, 1), placeOf(scores, 0));
  assert.deepEqual(placeOf(scores, 3), { place: 4, of: 4, next: 2 });
});
