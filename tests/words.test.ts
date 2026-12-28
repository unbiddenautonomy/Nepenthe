import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DataError, loadAll } from '../src/lib/load.ts';
import { say } from '../src/lib/fill.ts';
import { fill } from '../src/lib/words.ts';

const other = { WORDS: 'other', WORDS_DIR: 'tests/words' };

test('one name picks the words, the pages, the grid and the labels, in both directions', () => {
  const play = loadAll(undefined, {}), back = loadAll(undefined, other);
  assert.equal(play.words.name, 'plAIground');
  assert.equal(play.words.nav.all, 'All apps');
  assert.equal(play.words.settings.pages.with_me, false);
  assert.ok(play.grid.some((c) => c.name === 'Everyday tools' && c.projects.some((p) => p.id === 'mausam')));
  assert.deepEqual(play.tags(play.projects.find((p) => p.id === 'mausam')!), ['Everyday tools']);

  assert.equal(back.words.nav.all, 'Every gadget');
  assert.equal(back.words.settings.pages.with_me, true);
  assert.ok(back.grid.some((c) => c.name === 'Business systems' && c.projects.some((p) => p.id === 'mausam')));
  assert.ok(back.grid.some((c) => c.name === 'Glass blowing' && c.projects.length === 0));
  assert.deepEqual(back.tags(back.projects.find((p) => p.id === 'mausam')!), ['Business systems', 'Data analytics']);
  assert.deepEqual(loadAll(undefined, {}).words, play.words);
});
test('a words file that is not here stops the build and says so', () => {
  assert.throws(() => loadAll(undefined, { WORDS: 'missing' }), (e: Error) => e instanceof DataError && /words\/missing\.yaml does not exist/.test(e.message));
});
test('names are filled in at build, later ones are left alone, and an unknown one stops the build', () => {
  assert.deepEqual(fill({ name: 'X', thing: { one: 'app', many: 'apps' }, a: ['{Things} in {name}, {thing}, {visitor}'] }), { name: 'X', thing: { one: 'app', many: 'apps' }, a: ['Apps in X, app, {visitor}'] });
  assert.throws(() => fill({ a: 'All {thingz}' }), /\{thingz\}/);
  assert.equal(say('Hi {visitor}, {other}', { visitor: 'Asha {email}' }), 'Hi Asha {email}, {other}');
});
test('while the site says "we", its address cannot carry a personal name', () => {
  assert.throws(() => loadAll(undefined, { SITE_ADDRESS: 'https://plaiground.nachi-x.workers.dev' }), /personal name/);
  // The one name the owner agreed to passes in the workers.dev address, and nowhere else.
  assert.doesNotThrow(() => loadAll(undefined, {}));
  assert.throws(() => loadAll(undefined, { SITE_ADDRESS: 'https://unbidden.example.com' }), /personal name/);
  assert.doesNotThrow(() => loadAll(undefined, { ...other, SITE_ADDRESS: 'https://plaiground.nachi-x.workers.dev' }));
});
test('the Worker has the name the site\'s address is made from', () => {
  assert.match(readFileSync('wrangler.jsonc', 'utf8'), /"name": "plaiground"/);
});
