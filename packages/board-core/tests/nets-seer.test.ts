import { test } from 'node:test';
import { beats } from './practice.ts';

// Without any look-ahead on either side, so this is what the hints of eyes.ts and the added practice are worth.
test('5,000,000 games of practice with eyes beat 2,000,000 without', () => beats(5_000_000, 2_000_000, 0.52, 6_000));
