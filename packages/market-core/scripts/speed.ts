/**
 * Times all fifty companies. `node scripts/speed.ts build [folder]` writes the page for a phone or a laptop.
 * `node scripts/speed.ts [chromium] [firefox] [webkit]` runs that page here and prints the numbers. In Chromium it also
 * slows the processor four and six times, which is how the usual page tests stand in for a phone.
 */
import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright-core';
import type { Result } from '../speed/page.ts';

const here = resolve(import.meta.dirname, '../speed'), [first, folder] = process.argv.slice(2), out = resolve(first === 'build' && folder ? folder : join(here, '../dist/speed'));
mkdirSync(out, { recursive: true });
await build({ entryPoints: [join(here, 'page.ts'), join(here, 'worker.ts')], bundle: true, minify: true, format: 'iife', target: 'es2022', outdir: out });
cpSync(join(here, 'index.html'), join(out, 'index.html'));
console.log(`Written to ${out}`);
if (first !== 'build') {
  const engines = { chromium, firefox, webkit }, asked = process.argv.slice(2) as (keyof typeof engines)[];
  const server = createServer((q, r) => {
    const name = q.url === '/' ? 'index.html' : q.url!.slice(1);
    if (!['index.html', 'page.js', 'worker.js'].includes(name)) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': name.endsWith('js') ? 'text/javascript' : 'text/html' }).end(readFileSync(join(out, name)));
  }).listen(0);
  const url = `http://localhost:${(server.address() as AddressInfo).port}/`;
  type Speed = { speed: { run(quick: boolean): Promise<Result>; here(ticks: number): number } };
  for (const name of asked.length ? asked : Object.keys(engines) as (keyof typeof engines)[]) {
    const path = process.env[`${name.toUpperCase()}_PATH`], browser = await engines[name].launch(path ? { executablePath: path } : {});
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const { flat, runs } = await page.evaluate(() => (globalThis as unknown as Speed).speed.run(true));
    console.log(`${name} ${browser.version()}: ${flat.perTick.toFixed(3)} ms a market second, slowest in a hundred ${flat.slow.toFixed(3)}, ${flat.books} books, ${flat.traders} traders, ${flat.trades.toFixed(0)} trades`);
    for (const r of runs) console.log(`  ${String(r.speed).padStart(3)}×${r.ghost ? ' + ghost' : '        '}  ${(r.busy * 100).toFixed(1)}% of a core, late ${r.late}, ${r.fps.toFixed(0)} frames a second`);
    if (name === 'chromium') for (const rate of [1, 4, 6]) {
      await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate });
      const ms = await page.evaluate(() => (globalThis as unknown as Speed).speed.here(700));
      console.log(`  slowed ${rate}×: ${ms.toFixed(2)} ms a market second, so ${(ms * 12).toFixed(0)}% of a core at 60× with the ghost`);
    }
    await browser.close();
  }
  server.close();
}
