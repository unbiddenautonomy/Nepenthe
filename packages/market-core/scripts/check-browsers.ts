/**
 * Runs the twenty golden days inside real browsers and compares every tape with the one Node wrote, and then a few days of the record of
 * free play, whose tapes are in the file that the desk reads.
 * Usage: node scripts/check-browsers.ts [chromium] [firefox] [webkit], with all three when none is named.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { availableParallelism } from 'node:os';
import { build } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright-core';
import { GhostRecord, type DaySettings } from '../src/index.ts';
import type { Golden } from '../tests/golden.ts';

const engines = { chromium, firefox, webkit }, asked = process.argv.slice(2) as (keyof typeof engines)[];
const golden = JSON.parse(readFileSync(new URL('../tests/golden.json', import.meta.url), 'utf8')) as Golden;
const record = new GhostRecord(Buffer.from(JSON.parse(readFileSync(new URL('../../dtx/public/ghost/days.json', import.meta.url), 'utf8')) as string, 'base64')), { dates, seed } = record;
type Job = { golden: number } | { kept: DaySettings };
const kept = [0, Math.floor(dates.length / 2), dates.length - 1].map((i) => dates[i]!), jobs: Job[] = [...golden.days.map((_, i) => ({ golden: i })), ...kept.map((date): Job => ({ kept: { ruleset: record.ruleset, seed, date, wire: 'normal', closes: record.closes(date)! } }))];
const expected = [...golden.days.map((d) => d.hash), ...kept.map((d) => record.hash(d)!)];
const worker = (await build({
  stdin: { contents: `import { runGolden } from "../tests/golden.ts"; import { DAY_TICKS, openDay } from "../src/index.ts";
    const whole = (day) => { const m = openDay(day); m.step(DAY_TICKS); return m.hash(); };
    onmessage = ({ data: [i, job] }) => postMessage([i, 'golden' in job ? runGolden(job.golden) : whole(job.kept)]);`, resolveDir: import.meta.dirname, loader: 'ts' },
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
  const tapes = await page.evaluate(([jobs, cores]) => new Promise<string[]>((done, fail) => {
    const out: string[] = [];
    let next = 0, left = jobs.length;
    for (let i = 0; i < cores; i++) {
      const w = new Worker('/worker.js'), more = () => { if (next < jobs.length) { w.postMessage([next, jobs[next]]); next++; } else w.terminate(); };
      w.onmessage = (e: MessageEvent<[number, string]>) => { out[e.data[0]] = e.data[1]; if (--left === 0) done(out); more(); };
      w.onerror = (e) => { fail(new Error(e.message)); };
      more();
    }
  }), [jobs, Math.max(1, availableParallelism())] as const);
  const right = (from: number, to: number) => expected.slice(from, to).filter((h, i) => h === tapes[from + i]).length, old = right(0, golden.days.length), ghosts = right(golden.days.length, jobs.length), wrong = jobs.length - old - ghosts;
  console.log(`${wrong ? 'FAIL' : 'pass'}  ${name} ${browser.version()}: ${old} of ${golden.days.length} golden tapes match, and ${ghosts} of ${kept.length} days of free play give the tape that was kept (${kept.join(', ')})`);
  failed ||= wrong > 0;
  await browser.close();
}
server.close();
if (failed) process.exit(1);
