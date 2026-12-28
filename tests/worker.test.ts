import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker, { readNote } from '../worker/index.ts';
import { FILES, type Store } from '../worker/forecast.ts';
import { checkAccount, checkNames, whatIsWrong } from '../scripts/account.ts';

test('a note keeps what was typed, and an incomplete one says what is missing', () => {
  const n = readNote({ name: ' Asha ', email: 'asha@example.com', subject: 'Something like Mausam', message: 'A till for two shops.', like: 'Mausam' });
  assert.deepEqual(n, { name: 'Asha', reply: 'asha@example.com', sentence: 'Something like Mausam', note: 'A till for two shops.', project: 'Mausam' });
  assert.match(readNote({ email: 'x', message: 'y' }) as string, /name/);
  assert.match(readNote({ name: 'x', message: 'y' }) as string, /email/);
  assert.match(readNote({ name: 'x', email: 'y' }) as string, /few words/);
  assert.match(readNote({ name: 'x', email: 'y', message: 'n'.repeat(4001) }) as string, /message is too long/);
});
test('the trap and the clock catch scripts, and a form without scripts still passes', () => {
  const ok = { name: 'x', email: 'y', message: 'z' };
  assert.equal(readNote({ ...ok, website: 'http://spam' }), 'spam');
  assert.equal(readNote({ ...ok, open_ms: '200' }), 'spam');
  assert.equal(typeof readNote({ ...ok, open_ms: '' }), 'object');
});
test('a deploy stops when the key opens another account', async () => {
  const env = { CLOUDFLARE_ACCOUNT_ID: 'x', CLOUDFLARE_API_TOKEN: 'y' };
  const answer = (subdomain: string) => (async () => Response.json({ result: { subdomain } })) as unknown as typeof fetch;
  await assert.rejects(checkAccount('studio', env, answer('live-games')), /Nothing was deployed/);
  await assert.rejects(checkAccount('', env, answer('studio')), /site\.yaml/);
  await checkAccount('studio', env, answer('studio'));
  await assert.rejects(checkAccount('studio', env, (async () => Response.json({ result: null, errors: [{ code: 10000, message: 'Authentication error' }] })) as unknown as typeof fetch), /Authentication error \(10000\)/);
});
test('the forecast hands out its own files and nothing else', async () => {
  const asked: string[] = [];
  const store: Store = { async get(name) { asked.push(name); return name === 'today.json' || name === 'secret' ? new Response('{"v":1}').body : null; } };
  const ask = (path: string, method = 'GET', FORECAST: Store | undefined = store) =>
    worker.fetch(new Request(`https://example.com/api/forecast/file/${path}`, { method }), { FORECAST } as never);
  const found = await ask('today.json');
  assert.equal(found.status, 200);
  assert.match(found.headers.get('content-type')!, /json/);
  assert.match(found.headers.get('cache-control')!, /max-age=300/);
  assert.deepEqual(await found.json(), { v: 1 });
  // A name off the list is never even looked up.
  for (const path of ['secret', 'city/atlantis.bin', 'city/../secret', '', 'today.json/', 'TODAY.JSON']) assert.equal((await ask(path)).status, 404, path);
  assert.deepEqual(asked, ['today.json']);
  // Not there yet, no store at all, and a method that is not for reading.
  assert.equal((await ask('city/delhi.bin')).status, 404);
  assert.equal((await ask('today.json', 'GET', null as never)).status, 404);
  assert.equal((await ask('today.json', 'POST')).status, 405);
  assert.equal(FILES.size, 9 + 5 + 8 + 2 * 30);
});
test('a refused key says what is wrong with it, and never repeats it', async () => {
  const id = 'a'.repeat(32), token = 'secret-token-value', open = (...paths: string[]) => (async (url: string) => Response.json({ success: paths.some((p) => url.endsWith(p)) })) as unknown as typeof fetch;
  const says = async (i: string, t: string, get = open()) => { const s = (await whatIsWrong(i, t, get)).join(' '); assert.ok(!s.includes(t) && !s.includes(i)); return s; };
  assert.match(await says(token, id), /swapped/);
  assert.match(await says('me@example.com', token), /not an account ID/);
  assert.match(await says(id, 'b'.repeat(37)), /Global API Key/);
  assert.match(await says(id, token), /does not know this token/);
  assert.match(await says(id, token, open('/user/tokens/verify')), /opens nothing in this account/);
  assert.match(await says(id, token, open('/user/tokens/verify', `/accounts/${id}`, '/workers/scripts', '/d1/database')), /missing: Workers KV Storage \(edit\)\./);
});
test('a deploy never replaces a Worker or uses a store that this repository did not make', async () => {
  const env = { CLOUDFLARE_ACCOUNT_ID: 'x', CLOUDFLARE_API_TOKEN: 'y' };
  const has = (workers: Record<string, unknown[]>, stores: string[] = []) => (async (url: string) => {
    const path = new URL(url).pathname.replace(/^.*?\/accounts\/x/, ''), name = path.split('/')[3] ?? '';
    if (path.startsWith('/storage')) return Response.json({ result: stores.map((title) => ({ title })) });
    if (path.startsWith('/d1')) return Response.json({ result: stores.map((name) => ({ name })) });
    if (path.endsWith('/settings')) return name in workers ? Response.json({ result: { bindings: workers[name] } }) : Response.json({ result: null }, { status: 404 });
    return Response.json({ result: [] });
  }) as unknown as typeof fetch;
  const ours = [{ name: 'MADE_BY', type: 'plain_text', text: 'nepenthe' }];
  await checkNames(['plaiground', 'plaiground-rangrez'], env, has({ rangrez: [] }, ['somebody-elses']));
  await checkNames(['plaiground', 'plaiground-rangrez'], env, has({ plaiground: ours, 'plaiground-rangrez': ours }, ['plaiground-forecast', 'plaiground-notes']));
  const starter = (modified_on: string) => (async (url: string) => (url.endsWith('/workers/scripts') ? Response.json({ result: [{ id: 'plaiground', modified_on }] }) : has({ plaiground: [] })(url))) as unknown as typeof fetch;
  await checkNames(['plaiground'], env, starter('2026-12-28T12:58:12.935312Z'));
  await assert.rejects(checkNames(['plaiground'], env, starter('2026-12-28T15:00:00.000000Z')), /did not make/);
  await assert.rejects(checkNames(['plaiground'], env, has({ plaiground: [] })), /did not make[^]*a Worker named "plaiground"/);
  await assert.rejects(checkNames(['plaiground'], env, has({}, ['plaiground-forecast'])), /a KV store named/);
  await assert.rejects(checkNames(['plaiground'], env, has({}, ['plaiground-notes'])), /a D1 database named/);
  await assert.rejects(checkNames(['plaiground'], env, (async () => Response.json({ result: null }, { status: 403 })) as unknown as typeof fetch), /Could not tell/);
});
