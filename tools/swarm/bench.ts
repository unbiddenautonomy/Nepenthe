/**
 * Builds the bench page into one file, and runs it once on Chromium's software GPU to see that it works.
 *   npm run bench -w @nepenthe/swarm-school                 writes packages/swarm-school/dist/bench.html
 *   npm run bench -w @nepenthe/swarm-school -- --to a.html  writes it somewhere else
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { bundle, withPage } from './browser.ts';

const { values: { to, shot } } = parseArgs({ options: { to: { type: 'string', default: 'dist/bench.html' }, shot: { type: 'string' } } });
const script = (await bundle(new URL('./bench-page.ts', import.meta.url))).replaceAll('</script', '<\\/script');
const html = readFileSync(new URL('./bench.html', import.meta.url), 'utf8').replace('<!--script-->', () => `<script>\n${script}</script>`);
const file = resolve(to);
mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, html);
console.log(`${file}, ${(html.length / 1000).toFixed(0)} KB`);

const failed = await withPage(html, async (page) => {
  await page.click('#start');
  await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('#start')!.disabled, undefined, { timeout: 280_000 });
  if (shot) await page.screenshot({ path: shot, fullPage: true });
  const report = await page.evaluate(() => window.report);
  console.log(await page.textContent('#report') || `${await page.textContent('#headline')}. ${await page.textContent('#verdict')}`);
  return !report || report.wrong.length > 0 || report.checks.some((c) => !c.ok);
});
process.exitCode = failed ? 1 : 0;
