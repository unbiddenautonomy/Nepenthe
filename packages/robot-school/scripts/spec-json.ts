/** Writes `train/spec.json`, which is all that Python knows about the table and the policy's frame. A test compares it with `core/spec.ts`. */
import { writeFileSync } from 'node:fs';
import { FIRST, HAS_SPOON, MIRRORED, PAIRS, TABLE_PAIRS } from '../core/observe.ts';
import { levelsFor } from '../core/policy.ts';
import { SPEC, SPEC_HASH, STEPS } from '../core/spec.ts';

export const specJson = (): string => `${JSON.stringify({
  spec: SPEC_HASH, seen_from: FIRST, seen_pairs: PAIRS, seen_table_pairs: TABLE_PAIRS, seen_mirrored: MIRRORED, seen_spoon: HAS_SPOON, ...SPEC.policy,
  diffusion_levels: Object.fromEntries(STEPS.diffusion.map((k) => [k, levelsFor(k)])),
}, null, 1)}\n`;
if (import.meta.main) { writeFileSync(new URL('../train/spec.json', import.meta.url), specJson()); console.log('Wrote train/spec.json.'); }
