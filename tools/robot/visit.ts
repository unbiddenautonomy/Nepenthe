/**
 * Opens the built room the way a person does, and checks what they would see. One visit for each part of the page.
 *
 *   npm run visit -w @nepenthe/robot-school                      # every visit, in Chromium
 *   npm run visit -w @nepenthe/robot-school -- --visits record
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Browser, Page } from 'playwright-core';
import { replay, type Demo } from '../../packages/robot-school/core/demo.ts';
import { nextMove } from '../../packages/robot-school/core/planner.ts';
import { AT } from '../../packages/robot-school/core/world.ts';
import { withRoom, type BrowserName } from './browser.ts';
import { checkSet } from './check-human.ts';
import { flag } from './pool.ts';

type Probe = { world: number[]; state: string; kept: { warm: number; demos: Demo[] }; lesson: string };
const look = (page: Page) => page.evaluate(() => { const r = (globalThis as unknown as { robotSchool: Probe }).robotSchool; return { world: r.world, state: r.state, warm: r.kept.warm, demos: r.kept.demos.length }; });

/** A scripted pointer: it asks the planner where to go, ten times a second, and moves the mouse there. */
async function push(page: Page, enough: (seen: Awaited<ReturnType<typeof look>>) => boolean, limit = 90000): Promise<void> {
  const box = (await page.locator('.table').boundingBox())!, to = (x: number, y: number) => page.mouse.move(box.x + x * box.width, box.y + y * box.height);
  for (const end = Date.now() + limit; Date.now() < end;) {
    const seen = await look(page), w = Float64Array.from(seen.world);
    if (enough(seen)) return;
    if (seen.state === 'waiting') await to(w[AT.finger]!, w[AT.finger + 1]!);
    else if (seen.state !== 'over') await to(...nextMove(w, 1));
    await page.waitForTimeout(40);
  }
  throw new Error('The scripted pointer did not finish in time.');
}

const VISITS: Record<string, (browser: Browser, address: string) => Promise<void>> = {
  /** A pointer teaches by hand: the warm-ups are not kept, the rest are, they survive a reload, and the saved file replays. */
  async record(browser, address) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, acceptDownloads: true }), wrong: string[] = [];
    page.on('pageerror', (e) => wrong.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.addInitScript(() => { if (!localStorage.getItem('robot-school.record')) localStorage.setItem('robot-school.record', JSON.stringify({ v: 1, warm: 4, layout: 50000, demos: [] })); });
    await page.goto(`${address}?record`);
    assert.match((await page.locator('.counts').textContent())!, /Warm-up 5 of 5/); assert.ok(await page.getByRole('button', { name: 'Save human.json' }).isDisabled());
    await push(page, (s) => s.warm === 5 && s.state === 'waiting');
    assert.match((await page.locator('.counts').textContent())!, /0 of 100 kept/);
    await push(page, (s) => s.demos === 2);
    await page.reload(); assert.equal((await look(page)).demos, 2, 'the browser kept them');
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save human.json' }).click()]);
    const demos = JSON.parse(readFileSync((await file.path())!, 'utf8')) as Demo[];
    assert.deepEqual(checkSet(demos).dropped, []); assert.deepEqual(demos.map((d) => d.lesson), ['A', 'B']);
    for (const d of demos) assert.equal(replay(d), d.success_at, 'it replays to the same move');
    await page.getByRole('button', { name: 'Undo the last one' }).click(); assert.equal((await look(page)).demos, 1);
    const at = (await look(page)).world; await page.getByRole('button', { name: 'Skip this one' }).click(); assert.notDeepEqual((await look(page)).world, at);
    if (flag('shots')) await page.screenshot({ path: `${flag('shots')}/record.png` });
    assert.deepEqual(wrong, []);
  },
};

const chosen = flag('visits')?.split(',') ?? Object.keys(VISITS), name = (process.env['BROWSER'] ?? 'chromium') as BrowserName;
await withRoom(async (browser, address) => {
  await Promise.all(chosen.map(async (visit) => { const began = Date.now(); await VISITS[visit]!(browser, address); console.log(`${visit}: good, in ${((Date.now() - began) / 1000).toFixed(0)} seconds.`); }));
}, { name });
