/**
 * One whole lesson plan, from nothing to a weights file, with the settings on one line. The planner shows, a network
 * learns, and then for each round it has a go itself while the planner takes its hand and corrects it, and a new
 * network learns from all of that.
 *
 *   npm run teach -w @nepenthe/robot-school -- --out /tmp/flow.rsw --method flow --seed 0
 *   npm run teach -w @nepenthe/robot-school -- --out /tmp/flow.rsw --many 1600 --rounds 2 --corrected 1600 --train "--steps 30000 --batch 1024"
 *
 * It ends with the checking layouts' scores. PYTHON names the Python that has torch.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flag } from './pool.ts';

const out = flag('out'); if (!out) throw new Error('Say where the weights go: --out file.rsw.');
const method = flag('method') ?? 'flow', seed = flag('seed') ?? '0', rounds = Number(flag('rounds') ?? 0), many = flag('many') ?? '300', corrected = Number(flag('corrected') ?? many);
const train = (flag('train') ?? '').split(' ').filter(Boolean), first = (flag('first') ?? flag('train') ?? '').split(' ').filter(Boolean), score = (flag('score') ?? '--carries 8,4').split(' ').filter(Boolean);
const folder = mkdtempSync(join(tmpdir(), 'teach-')), here = (file: string) => fileURLToPath(new URL(file, import.meta.url)), python = process.env['PYTHON'] ?? 'python';
/** Where each round's corrections start among the teaching layouts, so that no two rounds share one. */
const FROM = 7000 / Math.max(1, rounds);
const run = (what: string, args: string[]) => { console.log(`> ${[what, ...args].join(' ')}`); const { status } = spawnSync(what, args, { stdio: 'inherit' }); if (status) process.exit(status); };
const demos = [join(folder, 'shown.jsonl')], rows = join(folder, 'rows.bin');
run('node', [here('make-demos.ts'), '--many', many, '--out', demos[0]!]);
for (let round = 0; ; round++) {
  run('node', [here('demos-to-rows.ts'), '--out', rows, ...demos]);
  const weights = join(folder, `round-${round}.rsw`);
  run(python, [here('../../packages/robot-school/train/train.py'), '--rows', rows, '--method', method, '--seed', seed, '--out', weights, ...(round < rounds ? first : train)]);
  run('node', [here('score.ts'), '--weights', weights, ...score]);
  if (round === rounds) { copyFileSync(weights, out); break; }
  demos.push(join(folder, `corrected-${round}.jsonl`));
  // The teaching layouts below 10,000 are the planner's. The first ones are shown, and the rest are for corrections.
  run('node', [here('make-demos.ts'), '--learner', weights, '--many', String(corrected), '--from', String(3000 + Math.round((FROM * round) / 4) * 4), '--out', demos.at(-1)!]);
}
