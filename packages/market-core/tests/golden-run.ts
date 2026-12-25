import { onEveryCore } from '../scripts/workers.ts';
import { GOLDEN_DAYS, runGolden } from './golden.ts';

/** The fingerprint of each golden day, run here on every core. */
export const hashes = await onEveryCore(import.meta.url, GOLDEN_DAYS.length, runGolden);
