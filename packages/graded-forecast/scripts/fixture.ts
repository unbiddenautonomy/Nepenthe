/**
 * Keeps a few of one night's files for the visits in `tools/forecast`: `node scripts/fixture.ts FROM`.
 * FROM is a folder that the daily job packed. Two cities and one layer of the map are enough for them, and for the tests of the page's sums.
 */
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [from] = process.argv.slice(2), to = join(import.meta.dirname, '../tests/fixture');
if (!from) throw new Error('Say which folder the files come from.');
rmSync(to, { recursive: true, force: true });
for (const name of ['today.json', 'league.json', 'failures.json', 'status.json', 'columns.json', 'forecast.json', 'models.json', 'trees.json', 'map/ai-temperature.bin', 'city/delhi.bin', 'city/mumbai.bin']) {
  mkdirSync(dirname(join(to, name)), { recursive: true });
  cpSync(join(from, name), join(to, name));
}
