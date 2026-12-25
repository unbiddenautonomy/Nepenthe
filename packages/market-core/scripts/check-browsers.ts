/**
 * Runs the twenty golden days inside real browsers and compares every tape with the one Node wrote.
 * Usage: node scripts/check-browsers.ts [chromium] [firefox] [webkit], with all three when none is named.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { availableParallelism } from 'node:os';
import { build } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright-core';
import type { Golden } from '../tests/golden.ts';

const engines = { chromium, firefox, webkit }, asked = process.argv.slice(2) as (keyof typeof engines)[];
const golden = JSON.parse(readFileSync(new URL('../tests/golden.json', import.meta.url), 'utf8')) as Golden;
const worker = (await build({
  stdin: { contents: 'import { runGolden } from "../tests/golden.ts"; onmessage = (e) => postMessage([e.data, runGolden(e.data)]);', resolveDir: import.meta.dirname, loader: 'ts' },
  bundle: true, write: false, format: 'iife', target: 'es2022',
})).outputFiles[0]!.text;
const server = createServer((q, r) => {
  if (q.url === '/worker.js') r.writeHead(200, { 'content-type': 'text/javascript' }).end(worker);
  else r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Golden days</title>');
}).listen(0);

let failed = false;
for (const name of asked.length ? asked : Object.keys(engines) as (keyof typeof engines)[]) {
  const path = process.env[`${name.toUpperCase()}_PATH`], browser = await engines[name].launch(path ? { executablePath: path } : {});
  const page = await browser.newPage();
  await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
  const tapes = await page.evaluate(([days, cores]) => new Promise<string[]>((done, fail) => {
    const out: string[] = [];
    let next = 0, left = days;
    for (let i = 0; i < cores; i++) {
      const w = new Worker('/worker.js'), more = () => { if (next < days) w.postMessage(next++); else w.terminate(); };
      w.onmessage = (e: MessageEvent<[number, string]>) => { out[e.data[0]] = e.data[1]; if (--left === 0) done(out); more(); };
      w.onerror = (e) => { fail(new Error(e.message)); };
      more();
    }
  }), [golden.days.length, Math.max(1, availableParallelism())] as const);
  const wrong = golden.days.filter((d, i) => d.hash !== tapes[i]);
  console.log(`${wrong.length ? 'FAIL' : 'pass'}  ${name} ${browser.version()}: ${golden.days.length - wrong.length} of ${golden.days.length} tapes match`);
  failed ||= wrong.length > 0;
  await browser.close();
}
server.close();
if (failed) process.exit(1);
