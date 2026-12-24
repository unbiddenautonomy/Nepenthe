/**
 * Runs the twenty golden days inside real browsers and compares every tape with the one Node wrote.
 * Usage: node scripts/check-browsers.ts [chromium] [firefox] [webkit], with all three when none is named.
 */
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright-core';
import type { Golden } from '../tests/golden.ts';

const engines = { chromium, firefox, webkit }, asked = process.argv.slice(2) as (keyof typeof engines)[];
const golden = JSON.parse(readFileSync(new URL('../tests/golden.json', import.meta.url), 'utf8')) as Golden;
const script = (await build({
  stdin: { contents: 'export { runGolden } from "../tests/golden.ts";', resolveDir: import.meta.dirname, loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'core', target: 'es2022',
})).outputFiles[0]!.text;

let failed = false;
for (const name of asked.length ? asked : Object.keys(engines) as (keyof typeof engines)[]) {
  const path = process.env[`${name.toUpperCase()}_PATH`], browser = await engines[name].launch(path ? { executablePath: path } : {});
  const page = await browser.newPage();
  await page.addScriptTag({ content: script });
  const tapes = await page.evaluate((seeds) => seeds.map((s) => (globalThis as unknown as { core: { runGolden(s: string): string } }).core.runGolden(s)), golden.days.map((d) => d.seed));
  const wrong = golden.days.filter((d, i) => d.hash !== tapes[i]);
  console.log(`${wrong.length ? 'FAIL' : 'pass'}  ${name} ${browser.version()}: ${golden.days.length - wrong.length} of ${golden.days.length} tapes match`);
  failed ||= wrong.length > 0;
  await browser.close();
}
if (failed) process.exit(1);
