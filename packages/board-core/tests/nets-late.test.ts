import { test } from 'node:test';
import { beats } from './practice.ts';

// In a file of its own, so that both long matches run at the same time.
test('300,000 games of practice beat 10,000', () => beats(300_000, 10_000));
