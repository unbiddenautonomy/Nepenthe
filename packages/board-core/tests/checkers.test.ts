import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Checkers } from '../src/checkers.ts';
import { perft } from './perft.ts';

// Published counts: https://talkchess.com/viewtopic.php?p=482292
test('move counts match the published ones, ten moves deep', () => {
  [7, 49, 302, 1469, 7361, 36768, 179740, 845931, 3963680, 18391564].forEach((n, i) => assert.equal(perft(new Checkers(), i + 1), n));
});
