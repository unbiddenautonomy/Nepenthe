import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as maths from '../src/maths.ts';
import { stream } from '../src/random.ts';
import { checkAll, checkFile } from '../scripts/check-rules.ts';

// Written by mpmath at 40 digits.
const reference = JSON.parse(readFileSync(new URL('./reference.json', import.meta.url), 'utf8')) as Record<'exp' | 'ln' | 'normalCdf' | 'normalDensity', [number, string][]>;

for (const [name, rows] of Object.entries(reference) as [keyof typeof reference, [number, string][]][])
  test(`${name} matches reference values to twelve significant figures`, () => {
    for (const [x, want] of rows) {
      const got = maths[name](x), w = Number(want);
      assert.ok(w === 0 ? got === 0 : Math.abs(got / w - 1) < 5e-13, `${name}(${x}) gave ${got}, wanted ${want}`);
    }
  });

test('the edges of exp and ln', () => {
  assert.equal(maths.exp(1000), Infinity);
  assert.equal(maths.exp(-1000), 0);
  assert.equal(maths.ln(0), -Infinity);
  assert.ok(Number.isNaN(maths.ln(-1)));
  assert.ok(Math.abs(maths.ln(5e-324) + 744.4400719213812) < 1e-9);
});

test('a stream repeats from its seed and name, and names do not run together', () => {
  const run = (...n: [string, ...string[]]) => { const s = stream(...n); return Array.from({ length: 5 }, () => s.bits()); };
  assert.deepEqual(run('a', 'noise', 'CLUB'), run('a', 'noise', 'CLUB'));
  assert.notDeepEqual(run('a', 'noise', 'CLUB'), run('a', 'noise', 'FLAT'));
  assert.notDeepEqual(run('a', 'bc'), run('ab', 'c'));
});

test('draws have the shape they claim', () => {
  const s = stream('shape'), n = 200_000;
  let sum = 0, square = 0, fourth = 0, uniform = 0, wait = 0, inside = 0;
  for (let i = 0; i < n; i++) {
    const z = s.normal(); sum += z; square += z * z; fourth += z ** 4; if (Math.abs(z) < 1) inside++;
    uniform += s.next(); wait += s.exponential();
  }
  assert.ok(Math.abs(sum / n) < 0.01);
  assert.ok(Math.abs(square / n - 1) < 0.015);
  assert.ok(Math.abs(fourth / n - 3) < 0.12);
  assert.ok(Math.abs(inside / n - 0.6827) < 0.005);
  assert.ok(Math.abs(uniform / n - 0.5) < 0.004);
  assert.ok(Math.abs(wait / n - 1) < 0.012);
});

test('neighbouring seeds share nothing', () => {
  const a = stream('day-1'), b = stream('day-2'), n = 50_000;
  let product = 0;
  for (let i = 0; i < n; i++) product += a.normal() * b.normal();
  assert.ok(Math.abs(product / n) < 0.02);
});

test('the market core keeps its build rules', () => assert.deepEqual(checkAll(), []));

test('the build rules catch what they are for', () => {
  const breaks = [
    'Math.exp(1)', 'Math.random()', 'Math["exp"](1)', 'const { log } = Math', 'const m = Math', '2 ** 3', 'let x = 2; x **= 2', 'Date.now()', 'new Date()',
    'performance.now()', 'globalThis.Math', '"a".localeCompare("b")', 'import x from "left-pad"', 'await import("./hidden.ts")',
    'import { hidden } from "./hidden.ts"', 'export * from "./internal.ts"', 'type H = import("./hidden.ts").Hidden',
  ];
  for (const text of breaks) assert.equal(checkFile('crowd.ts', text).length > 0, true, text);
  for (const text of ['Math.sqrt(2)', 'Math.floor(1.5)', 'x.Date', '({ exp: 1 })']) assert.deepEqual(checkFile('crowd.ts', text), [], text);
  assert.deepEqual(checkFile('ghost.ts', 'import { hidden } from "./hidden.ts"'), []);
  assert.equal(checkFile('signals/trust.ts', 'import { hidden } from "../hidden.ts"').length, 2);
  assert.equal(checkFile('strategies/fade.ts', 'import { fair } from "../crowd/fair.ts"').length, 1);
  assert.deepEqual(checkFile('models/hold.ts', 'import type { PublicView } from "../public.ts"'), []);
});
