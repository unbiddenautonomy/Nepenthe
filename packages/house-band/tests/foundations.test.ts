import assert from 'node:assert/strict';
import { test } from 'node:test';
import { between, chance, hash, pick } from '../core/dice.ts';
import { EDITION, LANES, MOST_HOLES, readLink, trackName, TRACKS, writeLink, type Hole, type Link } from '../core/link.ts';
import { FEELS, type Feel } from '../core/feel.ts';
import { CHANGERS, MOST_ROLLS, SOUNDS, type Lineup } from '../core/lineup.ts';
import { PLAYERS, VOICES } from '../core/style.ts';
import { asWritten, MIXED } from '../core/version.ts';
import { cosine, exp, exp2, gain, hertz, sine, tangent } from '../core/maths.ts';
import { checkAll, checkFile } from '../scripts/check-rules.ts';

const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: got ${got}, wanted ${want}`);

test('the dice give the same answer to the same question, and spread evenly', () => {
  assert.equal(hash(7, 'bass', 3), hash(7, 'bass', 3));
  assert.notEqual(hash(7, 'bass', 3), hash(7, 'tune', 3));
  assert.notEqual(hash(1, 2), hash(2, 1));
  // Written down so that a change to the hash cannot pass unnoticed.
  assert.deepEqual([hash(0), hash(1, 'key'), hash(1048575, 'tune', 12)], [493009611, 3983106118, 3172327492]);
  const seen = new Array<number>(12).fill(0);
  for (let i = 0; i < 12_000; i++) seen[pick([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], i, 'key')]!++;
  for (const n of seen) assert.ok(n > 850 && n < 1150, seen.join(' '));
  for (let i = 0; i < 1000; i++) { const c = chance(i, 'x'), b = between([53, 58], i, 'swing'); assert.ok(c >= 0 && c < 1 && b >= 53 && b <= 58); }
});

test('the band\'s own maths agrees with the reference functions', () => {
  for (let i = -4000; i <= 4000; i++) {
    const x = i / 997;
    near(sine(x), Math.sin(2 * Math.PI * x), 1e-9, `sine(${x})`);
    near(cosine(x), Math.cos(2 * Math.PI * x), 1e-9, `cosine(${x})`);
    near(exp2(x * 5) / 2 ** (x * 5), 1, 1e-9, `exp2(${x * 5})`);
    near(exp(x * 5) / Math.exp(x * 5), 1, 1e-8, `exp(${x * 5})`);
  }
  for (let i = 0; i < 450; i++) near(tangent(i / 2000) / (Math.tan((Math.PI * i) / 1000) || 1), i ? 1 : 0, 1e-7, `tangent ${i}`);
  near(hertz(69), 440, 0, 'A');
  near(hertz(60), 261.6255653005986, 1e-6, 'middle C');
  near(gain(-6), 0.5011872336272722, 1e-9, '-6 dB');
  assert.deepEqual([exp2(0), exp2(10), exp2(-3), exp2(2000), exp2(-2000)], [1, 1024, 0.125, Infinity, 0]);
});

const someLink = (i: number): Link => {
  const bars = pick([1, 2, 4, 8] as const, i, 'bars'), taken = new Set<number>(), holes: Hole[] = [];
  for (let n = hash(i, 'count') % (MOST_HOLES + 1), k = 0; holes.length < n; k++) {
    const step = hash(i, 'step', k) % (bars * 16), lane = hash(i, 'lane', k) % LANES;
    if (!taken.has(step * LANES + lane)) { taken.add(step * LANES + lane); holes.push({ step, lane, length: 1 + (hash(i, 'length', k) % 16) }); }
  }
  holes.sort((a, b) => a.step - b.step || a.lane - b.lane);
  const some = <T>(list: readonly T[], what: string): T[] => list.filter((_, n) => hash(i, what, n) % 3 === 0), sounds = Object.fromEntries(some(CHANGERS, 'sounds').map((p) => [p, pick<string>(SOUNDS[p], i, p)])) as Lineup['sounds'];
  const few = (list: readonly string[], what: string, most: number, usual: number) => Object.fromEntries(some(list, what).map((v) => [v, hash(i, what, v) % (most + 1)] as const).filter(([, n]) => n !== usual));
  return {
    style: 'h', number: hash(i, 'number') % TRACKS, side: 1 + (hash(i, 'side') % 40), card: holes.length ? { bars, holes } : null, tempo: hash(i, 'tempo') % 2 ? between([90, 150], i, 'bpm') : null,
    feel: Object.fromEntries(FEELS.map((f) => [f, hash(i, f) % 2 ? between([-20, 20], i, f, 'at') / 20 : 0])) as unknown as Feel, volumes: few(VOICES, 'volumes', 100, MIXED), lineup: { sounds, hands: hash(i, 'hands') % 4 === 0, rolls: few(PLAYERS, 'rolls', MOST_ROLLS, 0) },
  };
};
test('every link reads back to the same track, notes, faders, volumes, instruments and parts', () => {
  let longest = 0;
  for (let i = 0; i < 5000; i++) {
    const link = someLink(i), text = writeLink(link);
    assert.deepEqual(readLink(text), link);
    assert.deepEqual(readLink(`#${text.toUpperCase()}`), link);
    longest = Math.max(longest, text.length);
  }
  assert.ok(longest < 300, `the longest link has ${longest} characters`);
  assert.equal(trackName('h', 7 * 32768 + 19 * 1024 + 3 * 32 + 15), 'H-7K3F');
  assert.equal(writeLink({ ...asWritten(7 * 32768 + 19 * 1024 + 3 * 32 + 15), style: 'h', side: 3 }), 'h1-7k3f-s3');
});
test('a number typed with an O or an L is understood, and a damaged link is refused', () => {
  assert.equal(readLink('h1-o1l0')?.number, readLink('h1-0110')?.number);
  for (const bad of ['', 'hello', 'h1-7k3', 'h1-7k3f-', 'h1-7ku3', `h${EDITION + 1}-7k3f`, 'x1-7k3f', 'h1-7k3f-s0', 'h1-7k3f-c3a0b', 'h1-7k3f-c2a0', 'h1-7k3f-c1zzz', 'h1-7k3f-c2a0ba0b',
    'h1-7k3f-t20', 'h1-7k3f-t999', 'h1-7k3f-fa', 'h1-7k3f-fzz', 'h1-7k3f-f0m', 'h1-7k3f-f0a0b', 'h1-7k3f-i9a', 'h1-7k3f-i01', 'h1-7k3f-i99', 'h1-7k3f-p00', 'h1-7k3f-mzz', 'h1-7k3f-p01-f01', 'h1-7k3f-f01-f02', 'h1-7k3f-x01'])
    assert.equal(readLink(bad), null, bad);
});

test('the build rules hold, and catch each break', () => {
  assert.deepEqual(checkAll(), []);
  const caught = (name: string, text: string, words: RegExp) => assert.match(checkFile(name, text).join('\n'), words);
  caught('synth/a.ts', 'export const a = Math.sin(1);', /Math\.sin/);
  caught('synth/a.ts', 'const { sin } = Math;', /without naming/);
  caught('core/a.ts', 'export const a = Math.random();', /not seeded/);
  caught('core/a.ts', 'export const a = (x: number) => 2 ** x;', /\*\*/);
  caught('core/a.ts', 'export const a = Date.now();', /Date/);
  caught('core/a.ts', "import { x } from '../synth/x.ts';", /may only import/);
  caught('core/a.ts', "import fs from 'node:fs';", /may only import/);
  assert.deepEqual(checkFile('synth/a.ts', "import { sine } from '../core/maths.ts';\nexport const a = Math.floor(sine(2)) + 32 ** 4;"), []);
});
