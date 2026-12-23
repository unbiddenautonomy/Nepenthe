import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readNote } from '../worker/index.ts';
import { checkAccount } from '../scripts/account.ts';

test('a brief becomes one sentence, and an incomplete one says what is missing', () => {
  const n = readNote({ who: 'a shop', need: 'a prototype', like: 'Mausam', when: 'soon', name: 'Asha', reply: 'asha@example.com' });
  assert.ok(typeof n === 'object');
  assert.equal(n.sentence, 'I run a shop and I need a prototype, something like Mausam. I would like it soon.');
  assert.equal(n.project, 'Mausam');
  assert.match(readNote({ reply: 'x' }) as string, /name/);
  assert.match(readNote({ name: 'x' }) as string, /reply/);
  assert.match(readNote({ name: 'x', reply: 'y', note: 'n'.repeat(4001) }) as string, /too long/);
});
test('the trap and the clock catch scripts, and a form without scripts still passes', () => {
  const ok = { name: 'x', reply: 'y' };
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
});
