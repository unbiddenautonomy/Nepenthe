import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RULESET } from '../src/index.ts';
import { GOLDEN_DAYS, type Golden } from './golden.ts';

test('the golden days hold, or the ruleset has a new number', async () => {
  const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8')) as Golden;
  assert.equal(golden.ruleset, RULESET, 'run npm run golden for the new ruleset');
  const { hashes } = await import('./golden-run.ts');
  assert.deepEqual(GOLDEN_DAYS.map((d, i) => ({ ...d, hash: hashes[i] })), golden.days, 'a day gave a different tape under the same ruleset');
});
