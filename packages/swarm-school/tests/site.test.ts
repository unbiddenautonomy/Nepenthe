/** What the room says to the site, and that the site's own file on the room names the same things. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { CONTROLS, ID, SIGNALS, Signals } from '../room/site.ts';

test('the lesson is told once a second at most, and only when it has changed', () => {
  const said: [string, number][] = [], signals = new Signals((name, value) => said.push([name, value]));
  signals.tell({ generation: 1, walking: 0, champion: 0 }, 0);
  signals.tell({ generation: 2, walking: 0, champion: 0 }, 400);
  signals.tell({ generation: 3, walking: 0.118, champion: 0 }, 1000);
  signals.tell({ generation: 3, walking: 0.121, champion: 0 }, 2100);
  assert.deepEqual(said, [['generation', 1], ['walking', 0], ['generation', 3], ['walking', 0.12]]);
});
test('a champion is told when it goes further than any before it, and another swarm starts afresh', () => {
  const said: number[] = [], signals = new Signals((name, value) => { if (name === 'champion') said.push(value); });
  [0.02, 1.24, 1.2, 1.21, 5.06].forEach((champion, i) => signals.tell({ generation: i, walking: 0, champion }, i));
  assert.deepEqual(said, [1.2, 5.1]);
  signals.again(); signals.tell({ generation: 1, walking: 0, champion: 0.5 }, 9);
  assert.deepEqual(said, [1.2, 5.1, 0.5]);
});
test('the site\'s file on the room lists the same signals and controls, and fits what the site can show', () => {
  const file = parse(readFileSync(new URL('../../../rooms/swarm-school.yaml', import.meta.url), 'utf8')) as Record<string, unknown>;
  assert.equal(file['id'], ID); assert.deepEqual(file['signals'], [...SIGNALS]); assert.deepEqual(file['controls'], [...CONTROLS]);
  assert.equal(file['entry'], `/play/${ID}/`);
});
test('the number of tests on the site is the number there are', () => {
  const file = parse(readFileSync(new URL('../../../rooms/swarm-school.yaml', import.meta.url), 'utf8')) as { back: { tests: number } }, here = new URL('./', import.meta.url);
  const written = readdirSync(here).filter((f) => f.endsWith('.test.ts')).reduce((n, f) => n + readFileSync(new URL(f, here), 'utf8').split('\n').filter((line) => line.startsWith('test(')).length, 0);
  assert.equal(file.back.tests, written);
});
