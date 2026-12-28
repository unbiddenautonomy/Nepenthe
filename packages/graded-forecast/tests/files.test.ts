import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { openFiles, PLACES_TO_LOOK } from '../core/files.ts';

/** A site that has some files at each of the two places. */
function site(store: Record<string, unknown> | 'broken', copy: Record<string, unknown>) {
  const asked: string[] = [];
  const get = async (path: string) => {
    asked.push(path);
    const mine = path.startsWith(PLACES_TO_LOOK.store);
    if (mine && store === 'broken') throw new TypeError('The network is down');
    const from = mine ? (store as Record<string, unknown>) : copy, name = path.slice(PLACES_TO_LOOK[mine ? 'store' : 'copy'].length);
    if (!(name in from)) return new Response('Not found', { status: 404 });
    const what = from[name];
    return what instanceof Uint8Array ? new Response(what as BodyInit) : Response.json(what);
  };
  return { get, asked };
}
const copy = { 'today.json': { run: 'old' }, 'league.json': { n: 1 }, 'city/delhi.bin': new Uint8Array(gzipSync(new Uint8Array([1, 2, 3, 250]))) };

test('the store is used when the job has filled it, and the first file is not asked for twice', async () => {
  const { get, asked } = site({ ...copy, 'today.json': { run: 'new' } }, copy), files = await openFiles('store', get);
  assert.equal(files.from, 'store');
  assert.deepEqual(await files.json('today.json'), { run: 'new' });
  assert.deepEqual([...new Uint8Array(await files.bytes('city/delhi.bin'))], [1, 2, 3, 250]);
  assert.equal(asked.filter((p) => p.endsWith('today.json')).length, 1);
  assert.deepEqual(await files.json('today.json'), { run: 'new' });
});

test('with the store empty or out of reach, everything comes from the copy', async () => {
  for (const store of [{}, 'broken', { 'league.json': { n: 2 } }] as const) {
    const files = await openFiles('store', site(store, copy).get);
    assert.equal(files.from, 'copy');
    assert.deepEqual([await files.json('today.json'), await files.json('league.json')], [{ run: 'old' }, { n: 1 }]);
    assert.deepEqual([...new Uint8Array(await files.bytes('city/delhi.bin'))], [1, 2, 3, 250]);
  }
});

test('a room that is set to its copy never asks for the store', async () => {
  const { get, asked } = site({ 'today.json': { run: 'new' } }, copy), files = await openFiles('copy', get);
  assert.deepEqual([files.from, await files.json('today.json')], ['copy', { run: 'old' }]);
  assert.ok(asked.every((p) => !p.startsWith(PLACES_TO_LOOK.store)));
});

test('a page that answers for a missing route is not taken for the store', async () => {
  const { get } = site({}, copy);
  const files = await openFiles('store', async (path) => (path.startsWith(PLACES_TO_LOOK.store) ? new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }) : get(path)));
  assert.equal(files.from, 'copy');
});

test('a file that is missing says so, and is never taken from the other place', async () => {
  const files = await openFiles('store', site({ 'today.json': { run: 'new' } }, copy).get);
  await assert.rejects(files.json('league.json'), /league\.json could not be loaded/);
});
