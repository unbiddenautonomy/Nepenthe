import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listed, robots, siteName, sitemap } from '../src/lib/listing.ts';
import { loadAll } from '../src/lib/load.ts';

test('the site map holds the pages that are on, at the site\'s own address', () => {
  const d = loadAll(undefined, { SITE_ADDRESS: 'https://example.com/' }), other = loadAll(undefined, { SITE_ADDRESS: 'https://example.com', WORDS: 'other', WORDS_DIR: 'tests/words' });
  assert.ok(sitemap(d).includes('<loc>https://example.com/p/rangrez</loc>'));
  assert.ok(!listed(d).includes('/with-me') && listed(other).includes('/with-me'));
  assert.match(robots(d), /Sitemap: https:\/\/example\.com\/sitemap\.xml/);
  assert.deepEqual(JSON.parse(siteName(d)).url, 'https://example.com/');
});
test('without an address nothing points at one', () => {
  const d = loadAll(undefined, { SITE_ADDRESS: '' });
  assert.equal(d.address, '');
  assert.ok(!robots(d).includes('Sitemap'));
});
