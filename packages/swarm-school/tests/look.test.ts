import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ACCENTS } from '../room/look.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8'), tokens = read('../room/tokens.css');

test('the room wears the site\'s own colours', (t) => {
  assert.deepEqual([...tokens.matchAll(/^\[data-accent="(\w+)"\]/gm)].map((m) => m[1]), [...ACCENTS]);
  const at = '../../../src/styles/tokens.css', site = existsSync(new URL(at, import.meta.url)) ? read(at) : '';
  // The site's branch with this look may be merged before or after the room's.
  if (!site.includes('the white lab')) { t.skip('the site does not have this look yet'); return; }
  assert.equal(tokens, site, 'copy src/styles/tokens.css to room/tokens.css');
});
test('no colour stands in the room\'s style outside its first lines', () => {
  const later = read('../room/room.css').split('\n').filter((line) => !line.startsWith(':root')).join('\n').replaceAll('linear-gradient(#000 0 0)', '');
  assert.deepEqual(later.match(/#[0-9a-f]{3,8}\b(?=[;,\s)])|rgba?\(|hsl\(/gi) ?? [], []);
});
