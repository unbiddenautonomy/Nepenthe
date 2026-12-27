/**
 * Keeps a few of one night's files for the visits in `tools/forecast`: `node scripts/fixture.ts FROM`.
 * FROM is a folder that the daily job packed. Two cities, one layer of the map and the last thirteen months of the workshop are enough for them,
 * and for the tests of the page's sums.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { dayOf, textOf } from '../core/days.ts';
import type { Kit } from '../core/trial.ts';
import places from '../places.json' with { type: 'json' };

const [from] = process.argv.slice(2), to = join(import.meta.dirname, '../tests/fixture');
if (!from) throw new Error('Say which folder the files come from.');
rmSync(to, { recursive: true, force: true });
for (const name of ['today.json', 'league.json', 'league-rain.json', 'failures.json', 'status.json', 'columns.json', 'forecast.json', 'models.json', 'trees.json', 'grove.json', 'others.json', 'map/ai-temperature.bin', 'city/delhi.bin', 'city/mumbai.bin', 'others/delhi.bin', 'others/mumbai.bin']) {
  mkdirSync(dirname(join(to, name)), { recursive: true });
  cpSync(join(from, name), join(to, name));
}

// The workshop with fewer days to learn from, so that the visits do not wait for it.
const kit = JSON.parse(readFileSync(join(from, 'workshop.json'), 'utf8')) as Kit, whole = gunzipSync(readFileSync(join(from, 'workshop.bin'))), first = '2025-12-01', skip = dayOf(first) - dayOf(kit.first), days = kit.days - skip;
const rows = places.length * kit.columns.length, cut = Buffer.alloc(rows * days * 2);
for (let half = 0; half < 2; half++) for (let row = 0; row < rows; row++) whole.copy(cut, (half * rows + row) * days, (half * rows + row) * kit.days + skip, (half * rows + row + 1) * kit.days);
writeFileSync(join(to, 'workshop.json'), JSON.stringify({ ...kit, first, days, practice: '2026-06-01', exam: '2026-09-15' } satisfies Kit));
writeFileSync(join(to, 'workshop.bin'), gzipSync(cut, { level: 9 }));
console.log(`The workshop has ${days} days, up to ${textOf(dayOf(first) + days - 1)}.`);
