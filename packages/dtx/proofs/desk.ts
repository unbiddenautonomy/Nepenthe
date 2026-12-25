/** Opens a whole market in its own thread and hands it to desk-test.ts. It draws nothing. */
import { openSimulated } from '../src/open.ts';

const began = performance.now();
Object.assign(globalThis, { opening: openSimulated({ seed: 'desk test', date: '2026-12-24', wire: 'normal' }).then((desk) => ({ desk, took: performance.now() - began })) });
