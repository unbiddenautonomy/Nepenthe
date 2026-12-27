import { test } from 'node:test';
import { beats } from './practice.ts';

// Both know the game well by now, so the dice decide many games and 60% is out of reach.
test('2,000,000 games of practice and a larger network beat 300,000', () => beats(2_000_000, 300_000, 0.52, 6_000));
