import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readNote } from '../worker/index.ts';
import { checkAccount } from '../scripts/account.ts';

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
