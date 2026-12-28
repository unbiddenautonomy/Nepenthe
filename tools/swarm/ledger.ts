/**
 * Counts what the room has cost, for its Ledger: the Board's runs and those behind the bars, the minutes of GitHub's machines and the days of work.
 *   npm run ledger -w @nepenthe/swarm-school -- --repo owner/name
 * It needs `gh`, and asks GitHub for that repository's own runs.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { BarRecord } from '../../packages/swarm-school/board/bars.ts';
import type { CourseRecord } from '../../packages/swarm-school/board/course.ts';
import type { FoodRecord } from '../../packages/swarm-school/board/food.ts';
import { PLANS, readRecords } from './board.ts';
import { spec } from './record.ts';

const { values: { repo } } = parseArgs({ options: { repo: { type: 'string' } } });
if (!repo) throw new Error('Say which repository: --repo owner/name');
const root = fileURLToPath(new URL('../..', import.meta.url)), run = (what: string, ...args: string[]) => execFileSync(what, args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
const ask = <T>(path: string): T => JSON.parse(run('gh', 'api', `repos/${repo}/${path}`)) as T;

/** The minutes of a workflow's jobs, all of its runs together. */
function minutes(workflow: string): number {
  let ms = 0;
  for (let page = 1; ; page++) {
    const { workflow_runs: runs } = ask<{ workflow_runs: { id: number }[] }>(`actions/workflows/${workflow}/runs?per_page=100&page=${page}`);
    for (const { id } of runs) for (const { started_at: from, completed_at: to } of ask<{ jobs: { started_at: string | null; completed_at: string | null }[] }>(`actions/runs/${id}/jobs?per_page=100`).jobs) if (from && to) ms += Math.max(0, Date.parse(to) - Date.parse(from));
    if (runs.length < 100) return Math.round(ms / 60_000);
  }
}
const tally = (kept: readonly { spec: string; seconds: number }[], of: Parameters<typeof spec>[0] = {}) => { const now = kept.filter((r) => r.spec === spec(of)); return { runs: now.length, core_hours: Math.round(now.reduce((sum, r) => sum + r.seconds, 0) / 360) / 10 }; };
const days = new Set(run('git', 'log', '--format=%ad', '--date=short', '--', 'packages/swarm-school', 'tools/swarm').trim().split('\n'));
const ledger = {
  counted: new Date().toISOString().slice(0, 10), ...tally(readRecords()), bars: tally(readRecords<BarRecord>(PLANS['bars']!.home)), food: tally(readRecords<FoodRecord>(PLANS['food']!.home), { eats: true }), course: tally(readRecords<CourseRecord>(PLANS['course']!.home), { sees: true }), life: tally(readRecords<BarRecord>(PLANS['life']!.home)),
  recording_minutes: minutes('swarm-board.yml'), github_minutes: minutes('swarm-school.yml'),
  // Every record is made by the twin, on a processor. A public repository's machines are free, and nothing else was bought.
  gpu_hours: 0, dollars: 0, days: days.size,
};
writeFileSync(fileURLToPath(new URL('../../packages/swarm-school/board/ledger.json', import.meta.url)), `${JSON.stringify(ledger, null, 2)}\n`);
console.log(ledger);
