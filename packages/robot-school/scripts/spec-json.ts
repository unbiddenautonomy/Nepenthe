/** Writes `train/spec.json` and `train/feast.json`, which are all that Python knows about the small table, the big ones and the policy's frame on each. A test compares them with `core/`. */
import { writeFileSync } from 'node:fs';
import { FIRST, MIRRORED, PAIRS, TABLE_PAIRS } from '../core/observe.ts';
import { levelsFor } from '../core/policy.ts';
import { SPEC, SPEC_HASH, STEPS } from '../core/spec.ts';
import * as big from '../core/feast/observe.ts';
import { FEAST_HASH } from '../core/feast/policy.ts';

export const specJson = (): string => `${JSON.stringify({
  spec: SPEC_HASH, seen_from: FIRST, seen_pairs: PAIRS, seen_table_pairs: TABLE_PAIRS, seen_mirrored: MIRRORED, ...SPEC.policy,
  diffusion_levels: Object.fromEntries(STEPS.diffusion.map((k) => [k, levelsFor(k)])),
}, null, 1)}\n`;
export const feastJson = (): string => `${JSON.stringify({
  ...JSON.parse(specJson()) as object, spec: FEAST_HASH, seen_from: big.FIRST, seen_pairs: big.PAIRS, seen_table_pairs: [], seen_mirrored: big.MIRRORED, seen: big.SEEN, inputs: big.INPUTS,
}, null, 1)}\n`;
if (import.meta.main) { writeFileSync(new URL('../train/spec.json', import.meta.url), specJson()); writeFileSync(new URL('../train/feast.json', import.meta.url), feastJson()); console.log('Wrote train/spec.json and train/feast.json.'); }
