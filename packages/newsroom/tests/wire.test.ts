import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESS } from '@nepenthe/market-core';
import { TICKERS } from '../wire/rooms.ts';
import { TEMPLATES } from '../wire/templates.ts';

test('every line fits, names its room and says its thing once', () => {
  assert.equal(new Set(TEMPLATES.map((t) => t.text)).size, TEMPLATES.length);
  for (const { text, ticker, way, kind } of TEMPLATES) {
    assert.ok(text.length <= PRESS.length, `${text.length}: ${text}`);
    assert.ok(text.includes(TICKERS.find((t) => t.id === ticker)!.room.replace('The ', '')), text);
    assert.equal(way === 0, kind === 'neutral');
  }
});
