/** Writes the golden days for a new ruleset. It will not overwrite the ones for the current number with different tapes. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { RULESET } from '../src/index.ts';
import { GOLDEN_DAYS, type Golden } from '../tests/golden.ts';
import { hashes } from '../tests/golden-run.ts';

const file = new URL('../tests/golden.json', import.meta.url);
const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Golden : undefined;
const now: Golden = { ruleset: RULESET, days: GOLDEN_DAYS.map((d, i) => ({ ...d, hash: hashes[i]! })) };
if (old?.ruleset === RULESET && JSON.stringify(old) !== JSON.stringify(now)) {
  console.error(`The tapes have changed, and the ruleset is still ${RULESET}. Raise RULESET in src/day.ts, then run this again.`);
  process.exit(1);
}
writeFileSync(file, `${JSON.stringify(now, null, 1)}\n`);
console.log(`Twenty golden days written for ruleset ${RULESET}.`);
