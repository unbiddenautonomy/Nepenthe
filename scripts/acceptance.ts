/**
 * Drives the built site in a real browser. It builds with Rangrez's own Worker running on this machine,
 * so nothing here touches Cloudflare. Needs a Chromium: set CHROME to its path. ONLY="words" runs just the checks with those words in their name.
 * PORT moves it to other ports. WORDS and WORDS_DIR run the same checks on another words file, which is how the switch in site.yaml is tested.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadAll } from '../src/lib/load.ts';
import { say } from '../src/lib/fill.ts';
import sharp from 'sharp';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core';

const PORT = Number(process.env.PORT ?? 4310), SITE = `http://localhost:${PORT}`, GAME = `http://localhost:${PORT + 1}`;
const running: ChildProcess[] = [];
const state = mkdtempSync(join(tmpdir(), 'acceptance-'));
const serve = async (args: string[], url: string) => {
  running.push(spawn('npx', ['wrangler', 'dev', ...args, '--persist-to', join(state, new URL(url).port)], { stdio: 'ignore', detached: true }));
  for (let i = 0; i < 80; i++) { if (await fetch(url).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 500)); }
  throw new Error(`${url} did not start`);
};
// A ninth project: one file and one poster, in a folder of their own.
const extra = join(state, 'rooms');
mkdirSync(extra);
copyFileSync('posters/topgun.webp', join(extra, 'ninth.webp'));
copyFileSync('loops/mausam.mp4', join(extra, 'ninth.mp4'));
writeFileSync(join(extra, 'ninth.yaml'), 'id: ninth\ntitle: Ninth Thing\nplain: A test project\nroom: Test\nfloor: office\nsize: s\nskills: [Testing things]\nstatus: live\nlevel: 0\nway: frame\nentry: https://example.com/\nposter: ninth.webp\nloop: ninth.mp4\nfeatured: 1\ntry: Nothing.\nwhy: To test.\n');
writeFileSync(join(extra, 'old.yaml'), 'id: old\ntitle: Old Thing\nplain: A retired project\nroom: Test\nfloor: office\nsize: s\nstatus: retired\nlevel: 0\nway: frame\nentry: https://example.com/\nposter: ninth.webp\ntry: Nothing.\nwhy: To test.\n');
writeFileSync(join(extra, 'soon.yaml'), 'id: soon\ntitle: Soon Thing\nplain: A planned project\nroom: Test\nfloor: office\nsize: s\nstatus: planned\nlevel: 0\nway: frame\nposter: ninth.webp\ntry: Nothing.\nwhy: To test.\n');

const { words, slider } = loadAll(undefined, { ...process.env, EXTRA_ROOMS: extra });
const pages = ['/', '/work', '/p/rangrez', ...(words.settings.pages.with_me ? ['/with-me'] : [])];

const chrome = [process.env.CHROME, '/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
let browser: Browser | undefined;
const failed: string[] = [];
const check = async (name: string, options: BrowserContextOptions, fn: (p: Page) => Promise<unknown>) => {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const context = await browser!.newContext({ baseURL: SITE, viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(20_000);
  try { await fn(page); assert.deepEqual(errors, []); console.log(`pass  ${name}`); }
  catch (e) { failed.push(name); console.log(`FAIL  ${name}\n      ${(e as Error).message.split('\n').slice(0, 6).join('\n      ')}`); }
  await context.close();
};
const phone = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true };

try {
  if (!existsSync('.scratch/rangrez/node_modules')) execFileSync('node', ['scripts/deploy-demos.ts', '--prepare'], { stdio: 'inherit' });
  if (!existsSync('public/play/slipstream')) execFileSync('node', ['scripts/copy-static.ts'], { stdio: 'inherit' });
  execFileSync('npm', ['run', '-s', 'rooms'], { stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync('npm', ['run', '-s', 'build'], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, COPY_RANGREZ: `${GAME}/`, EXTRA_ROOMS: extra, SITE_ADDRESS: SITE } });
  await Promise.all([
    serve(['--port', `${PORT}`, '--inspector-port', `${PORT + 5200}`, '--var', 'DESK_KEY:acceptance'], `${SITE}/`),
    serve(['--config', '.scratch/rangrez/wrangler.jsonc', '--port', `${PORT + 1}`, '--inspector-port', `${PORT + 5201}`], `${GAME}/`),
  ]);
  browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  await Promise.all([
    check('the kicker, the name and the contact button show on a 360 by 640 screen, and nothing is wider than it', phone, async (p) => {
      for (const u of pages) { await p.goto(u); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360, u); }
      await p.goto('/');
      for (const l of [p.locator('.hero .kicker'), p.locator('h1'), p.locator('.top .btn.fill')]) {
        const b = (await l.boundingBox())!;
        assert.ok(b.y >= 0 && b.y + b.height <= 640);
      }
    }),
    check('controls on a phone are at least 44 px', phone, async (p) => {
      for (const u of pages) {
        await p.goto(u);
        const small = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.btn, .back, .arr, .top button, .turn label, .bot, input:not(.sr):not([type=hidden]):not([tabindex])')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 43.5 || (r.width < 43.5)) && !e.closest('.trap'); }).map((e) => `${e.className} ${e.textContent!.trim()}`));
        assert.deepEqual(small, [], u);
      }
    }),
    check('no project code and one loop at most before a tap, and nothing from another site', {}, async (p) => {
      const asked: string[] = [];
      p.on('request', (r) => asked.push(r.url()));
      await p.goto('/#things');
      await p.waitForTimeout(1500);
      assert.equal(asked.filter((u) => u.startsWith(GAME) || u.includes('/play/')).length, 0);
      assert.ok(new Set(asked.filter((u) => u.endsWith('.mp4'))).size <= 1);
      assert.equal(asked.filter((u) => !u.startsWith(SITE)).length, 0);
    }),
    check('the slider moves by keyboard, arrow, dot and link, and never by itself', {}, async (p) => {
      await p.goto('/#things');
      const at = async (n: string) => p.waitForFunction((v) => document.querySelector('.count')!.textContent!.startsWith(v), n);
      await at('01');
      await p.locator('#track').focus();
      await p.keyboard.press('ArrowRight'); await at('02');
      await p.click('[data-step="1"]'); await at('03');
      await p.click('[data-to="0"]'); await at('01');
      await p.waitForTimeout(3000); await at('01');
      await p.locator('#grid a', { hasText: 'SlipStream' }).first().click(); await at('04');
    }),
    check('a ninth file reaches the slider, the grid, the index, search and its own page, and "featured" moves it up', {}, async (p) => {
      await p.goto('/');
      assert.equal(await p.locator('.slide').count(), slider.length);
      assert.equal(await p.locator('.slide h3').first().textContent(), 'Ninth Thing');
      await p.locator('#grid a', { hasText: 'Ninth Thing' }).waitFor();
      await p.goto('/work');
      await p.fill('[name=q]', 'ninth');
      assert.equal(await p.locator('[data-item]:visible').count(), 1);
      await p.fill('[name=q]', '');
      await p.click('[data-theme-to=music]');
      assert.deepEqual(await p.locator('[data-item]:visible h3').allInnerTexts(), ['MixIt']);
      await p.goto('/p/ninth');
      assert.equal(await p.locator('h1').innerText(), 'Ninth Thing');
    }),
    check('the portal opens over Home, changes the address, dives on, and Back returns to the same place', {}, async (p) => {
      await p.goto('/#things');
      await p.waitForTimeout(1200);
      await p.click('.pips [data-to="1"]'); await p.waitForTimeout(900);
      await p.click('#on-rangrez .btn.fill');
      await p.waitForURL('**/p/rangrez');
      assert.equal(await p.locator('.detail h1').innerText(), 'Rangrez');
      assert.match(await p.title(), /^Rangrez/);
      const y = await p.evaluate(() => scrollY);
      await p.waitForFunction(() => !document.querySelector('.detail')!.getAnimations().length);
      await p.keyboard.press('ArrowRight');
      await p.waitForURL('**/p/mausam');
      await p.waitForTimeout(1500);
      await p.goBack();
      await p.waitForFunction(() => !document.querySelector('.detail h1') && !document.documentElement.classList.contains('closing'));
      assert.match(p.url(), /\/#things$/);
      assert.equal(await p.title(), words.title);
      assert.ok(Math.abs((await p.evaluate(() => scrollY)) - y) < 4, 'the page kept its place');
      assert.match((await p.locator('.count').textContent())!, /^03/);
      await p.goForward();
      await p.locator('.detail h1', { hasText: 'Mausam' }).waitFor();
      await p.reload();
      await p.locator('h1', { hasText: 'Mausam' }).waitFor();
      await p.goBack();
      await p.locator('#hero').waitFor();
    }),
    check('nothing in the portal turns see-through on the way in or out', {}, async (p) => {
      await p.goto('/work');
      await p.locator('#games .plate a').first().click();
      const least = () => p.evaluate(async () => {
        let min = 1;
        for (const end = performance.now() + 1500; performance.now() < end; await new Promise(requestAnimationFrame)) min = Math.min(min, Number(getComputedStyle(document.querySelector('.detail')!).opacity));
        return min;
      });
      assert.equal(await least(), 1);
      await p.locator('[data-home]').click();
      assert.equal(await least(), 1);
    }),
    check('with reduced motion a project opens at once and no recording starts', { reducedMotion: 'reduce' }, async (p) => {
      await p.goto('/work');
      await p.locator('#business .plate a').first().click();
      await p.locator('.detail h1', { hasText: 'Mausam' }).waitFor({ timeout: 1500 });
      assert.equal(await p.locator('.detail video[src]').count(), 0);
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !document.querySelector('.detail h1'));
    }),
    check('day, night and accent are kept from page to page', {}, async (p) => {
      await p.goto('/');
      await p.click('#theme');
      await p.click('[data-accent-to=coral]');
      await p.goto('/p/mausam');
      assert.deepEqual(await p.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.accent]), [words.settings.theme === 'light' ? 'dark' : 'light', 'coral']);
    }),
    check('the droid opens, answers and closes by keyboard', {}, async (p) => {
      await p.goto('/work');
      await p.locator('.bot').focus();
      await p.keyboard.press('Enter');
      await p.keyboard.type('hello');
      await p.keyboard.press('Enter');
      await p.waitForFunction((line) => [...document.querySelectorAll('.clog .b')].filter((b) => b.textContent === line).length === 2, words.guide.line);
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#chat').isVisible(), false);
    }),
    check('building, planned and retired show their state and offer no broken button', {}, async (p) => {
      await p.goto('/p/mixit');
      assert.equal(await p.locator('[data-power]').count(), 0);
      await p.getByText('Still being built').waitFor();
      await p.goto('/p/old');
      await p.getByText('Retired, still open').waitFor();
      assert.equal(await p.locator('[data-power]').count(), 1);
      await p.goto('/work');
      await p.locator('#archive').getByText('Old Thing').waitFor();
      assert.equal(await p.getByRole('link', { name: 'Soon Thing' }).count(), 0);
      assert.equal((await p.request.get('/p/soon')).status(), 404);
    }),
    check('SlipStream plays from the site\'s own address and closes again', {}, async (p) => {
      await p.goto('/p/slipstream');
      await p.locator('[data-power]').click();
      const f = p.frameLocator('iframe');
      await f.locator('canvas').first().waitFor();
      assert.match((await p.locator('iframe').getAttribute('src'))!, new RegExp(`^${SITE}/play/slipstream/`));
      await f.getByText('km/h').first().waitFor();
      await p.locator('[data-power]').click();
      assert.equal(await p.locator('iframe').count(), 0);
    }),
    check('Swarm school opens untaught, learns after Play, tells the site how it goes, does what the site asks, and closes', {}, async (p) => {
      await p.goto('/p/swarm-school');
      await p.evaluate(() => { const told: Record<string, unknown[]> = {}; Object.assign(window, { told }); document.addEventListener('project', (e) => { const m = (e as CustomEvent).detail; (told[m.name ?? m.type] ??= []).push(m.value); }); });
      await p.locator('[data-power]').click();
      const f = p.frameLocator('iframe'), told = () => p.evaluate(() => (window as unknown as { told: Record<string, number[]> }).told);
      const ask = (m: object) => p.evaluate((message) => document.querySelector('iframe')!.contentWindow!.postMessage({ v: 1, ...message }, location.origin), m);
      await f.getByRole('button', { name: 'Play', exact: true }).waitFor();
      assert.equal(await f.locator('#dress').isVisible(), false, 'the site has its own switch for day and night');
      await ask({ type: 'control', name: 'creature', value: 'tent' }); await f.getByText('The tent, untaught.').waitFor();
      await p.waitForTimeout(1500); assert.deepEqual(Object.keys(await told()), ['ready'], 'nothing learns before Play');
      await f.getByRole('button', { name: 'Play', exact: true }).click();
      await p.waitForFunction(() => { const { told: t } = window as unknown as { told: Record<string, number[]> }; return (t.generation?.at(-1) ?? 0) > 3 && t.champion?.length && t.walking?.length; }, undefined, { timeout: 60_000 });
      await ask({ type: 'pause' }); await p.waitForTimeout(1200); const before = (await told()).generation!.length; await p.waitForTimeout(2500); assert.equal((await told()).generation!.length, before, 'it rests while the site asks for it');
      await ask({ type: 'resume' }); await p.waitForFunction((n) => (window as unknown as { told: Record<string, number[]> }).told.generation!.length > n, before, { timeout: 30_000 });
      await p.locator('[data-power]').click();
      assert.equal(await p.locator('iframe').count(), 0);
    }),
    check('Robot school plays inside the site, tells it how it goes, does what the site asks, and closes', {}, async (p) => {
      await p.goto('/p/robot-school');
      await p.evaluate(() => { const told: Record<string, unknown[]> = {}; Object.assign(window, { told }); document.addEventListener('project', (e) => { const m = (e as CustomEvent).detail; (told[m.name ?? m.type] ??= []).push(m.value); }); });
      await p.locator('[data-power]').click();
      const f = p.frameLocator('iframe'), frame = () => p.frames().find((one) => one.url().includes('/play/robot-school/'))!;
      const ask = (m: object) => p.evaluate((message) => document.querySelector('iframe')!.contentWindow!.postMessage({ v: 1, ...message }, location.origin), m);
      const heard = (name: string, value?: unknown) => p.waitForFunction(({ name, value }) => { const said = (window as unknown as { told: Record<string, unknown[]> }).told[name]; return value === undefined ? said?.length : said?.at(-1) === value; }, { name, value }, { timeout: 60_000 });
      const now = () => frame().evaluate(() => { const { method, steps, problem: lesson, move, drawn } = (globalThis as unknown as { robotSchool: Record<string, number | string> }).robotSchool; return { method, steps, lesson, move, drawn }; });
      await heard('method', 'flow'); await heard('plan_ms');
      assert.equal(await f.locator('.dress').isVisible(), false, 'the site has its own switch for day and night');
      await ask({ type: 'control', name: 'lesson', value: 'A' }); await ask({ type: 'control', name: 'steps', value: 2 }); await p.waitForTimeout(300);
      const { lesson, steps } = await now(); assert.deepEqual({ lesson, steps }, { lesson: 'A', steps: 2 });
      await ask({ type: 'control', name: 'method', value: 'planner' }); await heard('method', 'planner'); await heard('outcome', 'success');
      await ask({ type: 'pause' }); await p.waitForTimeout(300); const before = await now(); await p.waitForTimeout(1500); assert.deepEqual(await now(), before, 'it rests while the site asks for it');
      await ask({ type: 'resume' }); await p.waitForTimeout(1500); assert.ok(Number((await now()).drawn) > Number(before.drawn));
      await p.locator('[data-power]').click();
      assert.equal(await p.locator('iframe').count(), 0);
    }),
    check('Graded forecast opens on a graded evening, tells the site who was closest, does what the site asks, rests, and closes', {}, async (p) => {
      await p.goto('/p/graded-forecast');
      await p.evaluate(() => { const told: Record<string, unknown[]> = {}; Object.assign(window, { told }); document.addEventListener('project', (e) => { const m = (e as CustomEvent).detail; (told[m.name ?? m.type] ??= []).push(m.value); }); });
      await p.locator('[data-power]').click();
      const f = p.frameLocator('iframe'), told = () => p.evaluate(() => (window as unknown as { told: Record<string, unknown[]> }).told);
      const ask = (m: object) => p.evaluate((message) => document.querySelector('iframe')!.contentWindow!.postMessage({ v: 1, ...message }, location.origin), m);
      await f.locator('html[data-ready]').waitFor();
      await p.waitForFunction(() => 'reading' in (window as unknown as { told: object }).told);
      const first = await told();
      assert.ok(['ai', 'physics', 'best'].includes(String(first.closest![0])) && typeof first.reading![0] === 'number', JSON.stringify(first));
      assert.equal(await f.locator('html').getAttribute('data-theme'), await p.evaluate(() => document.documentElement.dataset.theme), 'it wears what the site wears');
      await ask({ type: 'control', name: 'city', value: 'mumbai' }); await f.locator('[data-city=mumbai][aria-pressed=true]').waitFor();
      await ask({ type: 'control', name: 'truth', value: 'analysis' }); await f.locator('#compare-tab').click(); await f.locator('#ranks button').first().waitFor();
      assert.equal(await f.locator('#filters [data-of=judge]').inputValue(), 'analysis', 'the models are compared by the judge that the site asked for');
      await f.locator('#forecast-tab').click(); await f.locator('#run').click(); await ask({ type: 'pause' }); await p.waitForTimeout(300);
      const at = await f.locator('#when').innerText(); await p.waitForTimeout(1200); assert.equal(await f.locator('#when').innerText(), at, 'it rests while the site asks for it');
      await ask({ type: 'resume' }); await f.locator('#when').getByText(at, { exact: true }).waitFor({ state: 'detached' });
      await p.locator('[data-power]').click();
      assert.equal(await p.locator('iframe').count(), 0);
    }),
    check('Rangrez: a guest joins inside the frame, reloads, and still holds the seat', {}, async (p) => {
      const open = async () => { await p.goto('/p/rangrez'); await p.locator('[data-power]').focus(); await p.keyboard.press('Enter'); return p.frameLocator('iframe'); };
      let f = await open();
      await f.locator('#uname').fill('Asha');
      await f.locator('#guest').click();
      await f.getByRole('button', { name: /create a room/i }).click();
      const code = (await f.locator('.code').first().innerText()).trim();
      assert.match(code, /^[A-Z]{4}$/);
      f = await open();
      await f.getByText(code).first().waitFor();
      assert.equal(await f.locator('#guest').count(), 0);
    }),
    check('on a phone the Stage fills the screen and Close brings the page back', phone, async (p) => {
      await p.goto('/p/rangrez');
      await p.locator('[data-power]').tap();
      const b = (await p.locator('iframe').boundingBox())!;
      assert.ok(b.width === 360 && b.height > 560, JSON.stringify(b));
      await p.getByRole('button', { name: 'Close Rangrez' }).tap();
      assert.equal(await p.locator('iframe').count(), 0);
    }),
    check('a note started from a project page arrives with that project named', {}, async (p) => {
      await p.goto('/work');
      await p.locator('#games .plate a', { hasText: 'SlipStream' }).click();
      await p.waitForURL('**/p/slipstream');
      await p.waitForTimeout(1500);
      await p.getByText(words.things.ask).click();
      const form = p.locator('.detail [data-note]');
      await form.locator('[name=name]').fill('Test <b>One</b>');
      await form.locator('[name=email]').fill('one@example.com');
      await form.locator('[name=message]').fill('A race for a shop window.');
      await form.getByRole('button', { name: words.contact.button }).click();
      await p.getByText(say(words.contact.sent, { visitor: 'Test <b>One</b>', email: 'one@example.com' })).waitFor();
      const desk = await p.request.get('/desk', { headers: { authorization: `Basic ${btoa('desk:acceptance')}` } });
      const html = await desk.text();
      assert.ok(html.includes(`${say(words.things.subject, { project: 'SlipStream' })}</b> (from SlipStream)`));
      assert.match(html, /A race for a shop window/);
      assert.ok(!html.includes('<b>One</b>'), 'the desk escapes what visitors type');
      assert.equal((await p.request.get('/desk')).status(), 401);
    }),
    check('with scripting off, pages read, link and send a note', { javaScriptEnabled: false }, async (p) => {
      await p.goto('/');
      for (const id of ['rangrez', 'slipstream', 'mausam']) { assert.ok(await p.locator(`.slide a.btn[href="/p/${id}"]`).isVisible()); assert.ok(await p.locator(`.belt a[href="/p/${id}"]`).isVisible()); }
      await p.goto('/p/rangrez');
      assert.equal(await p.locator('[data-power]').getAttribute('href'), `${GAME}/`);
      await p.locator('label[for=back]').click();
      await p.getByText('Each game is its own small server').waitFor();
      await p.getByText(words.things.ask).click();
      await p.fill('[name=name]', 'No Script');
      await p.fill('[name=email]', 'two@example.com');
      await p.fill('[name=message]', 'Hello.');
      await p.getByRole('button', { name: words.contact.button }).click();
      await p.waitForURL('**/sent');
    }),
    check('the test page passes every frame message both ways', {}, async (p) => {
      await p.goto('/test/messages');
      await p.waitForFunction(() => document.querySelectorAll('#heard li').length >= 3);
      const types = async (l: string[]) => l.map((t) => JSON.parse(t).type);
      assert.deepEqual(await types(await p.locator('#heard li').allInnerTexts()), ['ready', 'signal', 'score']);
      assert.deepEqual(await types(await p.frameLocator('#child').locator('#heard li').allInnerTexts()), ['hello', 'control', 'pause', 'resume']);
    }),
    check('the words file sets the name, the labels, the look and the pages, and nothing of the other file is left', {}, async (p) => {
      await p.goto('/');
      const text = async (l: string) => (await p.locator(l).allTextContents()).map((t) => t.trim());
      assert.deepEqual(await text('h1.name'), [words.name]);
      assert.equal(await p.locator('h1.name').innerText(), words.name, 'the styling changes no capitals');
      assert.deepEqual(await text('h1.name b'), words.accent_letters ? [words.accent_letters] : []);
      assert.deepEqual(await text('.jump a'), Object.values(words.hero.jumps));
      assert.deepEqual(await text('main .sh h2'), [words.about.title, words.offer.title, words.grid.title, words.things.title, words.contact.title]);
      assert.equal(await p.getAttribute('meta[name=description]', 'content'), words.description);
      assert.deepEqual(await p.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.accent]), [words.settings.theme, words.settings.accent]);
      assert.deepEqual(await text('footer a'), ['Home', words.nav.all, ...(words.settings.pages.with_me ? [words.with_me!.link] : []), ...words.contact.extra.map((e) => e.label)]);
      for (const id of Object.keys(words.hero.jumps)) assert.equal(await p.locator(`section#${id}`).count(), 1, `#${id} leads somewhere`);
      assert.equal((await p.request.get('/with-me')).status(), words.settings.pages.with_me ? 200 : 404);
      await p.goto('/p/mausam');
      assert.equal(await p.locator('.client > p').count(), words.settings.client_lines ? 1 : 0);
      await p.goto('/sent');
      await p.getByText(words.contact.sent_page).waitFor();
      assert.equal(await p.locator('.top .btn.fill').getAttribute('href'), '/#contact');
    }),
    check('the site map lists pages that open, and each one names itself and has a picture for shared links', {}, async (p) => {
      const get = (u: string) => p.request.get(u);
      assert.match(await (await get('/robots.txt')).text(), new RegExp(`Sitemap: ${SITE}/sitemap.xml`));
      const urls = [...(await (await get('/sitemap.xml')).text()).matchAll(/<loc>([^<]+)/g)].map((m) => m[1]!);
      assert.equal(urls.includes(`${SITE}/with-me`), words.settings.pages.with_me);
      for (const u of ['/', '/work', '/p/ninth', '/p/old']) assert.ok(urls.includes(`${SITE}${u}`), u);
      for (const u of urls) {
        const r = await get(u), html = await r.text(), tag = (name: string) => html.match(new RegExp(`(?:property|name|rel)="${name}" (?:content|href)="([^"]*)"`))?.[1];
        assert.equal(r.status(), 200, u);
        assert.equal(r.headers()['x-robots-tag'], undefined, u);
        assert.deepEqual([tag('canonical'), tag('og:url'), tag('og:site_name')], [u, u, words.name]);
        assert.ok(tag('og:title') && tag('og:description') && tag('twitter:card'), u);
        const picture = await sharp(await (await get(tag('og:image')!)).body()).metadata();
        assert.deepEqual([picture.format, picture.width, picture.height], ['jpeg', 1200, 630], u);
      }
      const home = await (await get('/')).text();
      assert.equal(JSON.parse(home.match(/<script type="application\/ld\+json">([^<]+)/)![1]!).name, words.name);
      for (const u of ['/sent', '/not-a-page']) assert.match(await (await get(u)).text(), /<meta name="robots" content="noindex"/);
      for (const u of ['/play/slipstream/', '/play/swarm-school/', '/play/graded-forecast/', '/test/messages']) assert.equal((await get(u)).headers()['x-robots-tag'], 'noindex', u);
    }),
    check('the gadgets run: the glass reads what is written on it, the belt opens an app and the page comes back to it, and the tape counts', {}, async (p) => {
      await p.goto('/');
      await p.locator('[data-gadget=dash]').scrollIntoViewIfNeeded();
      await p.mouse.move(700, 400);
      await p.mouse.wheel(0, 120); // only a visitor's own scrolling counts
      await p.waitForFunction(() => /^0\.0[1-9]|^0\.[1-9]/.test(document.querySelector('.odo b')!.textContent!));
      const glass = p.locator('[data-gadget=ink]');
      await glass.scrollIntoViewIfNeeded();
      await p.waitForFunction(() => document.querySelector('.ans')!.textContent === 'hello', undefined, { timeout: 30_000 });
      const belt = p.locator('[data-gadget=belt]');
      await belt.evaluate((e) => e.scrollIntoView({ block: 'end', behavior: 'instant' }));
      const box = (await belt.boundingBox())!, y = await p.evaluate(() => scrollY);
      await p.mouse.move(box.x + box.width / 2, box.y + 50);
      await p.waitForTimeout(1200);
      const at = (await p.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('a')?.getAttribute('href') ?? null, [box.x + box.width / 2, box.y + 50])) ?? (await p.mouse.move(box.x + box.width / 2 + 62, box.y + 50), await p.evaluate(([x, y]) => document.elementFromPoint(x!, y!)!.closest('a')!.getAttribute('href'), [box.x + box.width / 2 + 62, box.y + 50]));
      await p.mouse.down(); await p.mouse.up();
      await p.waitForURL(`**${at}`);
      await p.waitForFunction(() => !document.querySelector('.detail')!.getAnimations().length);
      await p.goBack();
      await p.waitForFunction(() => !document.querySelector('.detail h1') && !document.documentElement.classList.contains('closing'));
      assert.ok(Math.abs((await p.evaluate(() => scrollY)) - y) < 4, 'the page kept its place');
    }),
    check('the glass: two words come back with their space, crossing a letter out takes it away, Undo brings it back, a tap swaps a letter and a late cross turns an l into a t', {}, async (p) => {
      await p.goto('/');
      const glass = p.locator('[data-gadget=ink]'), reads = (t: string) => p.waitForFunction((t) => document.querySelector('.ans')!.textContent === t, t, { timeout: 8000 }).catch(async () => assert.fail(`"${await p.locator('.ans').textContent()}" was read, not "${t}"`)).then(() => p.waitForTimeout(400)); // a doubtful word is looked at twice
      await glass.scrollIntoViewIfNeeded();
      const pad = (await p.locator('.pad').boundingBox())!, demos = JSON.parse(readFileSync('src/client/gadgets/demo.json', 'utf8')) as { t: string; s: number[][][] }[];
      const draw = async (k: number[][]) => { await p.mouse.move(k[0]![0]!, k[0]![1]!); await p.mouse.down(); for (const [x, y] of k.slice(1)) await p.mouse.move(x!, y!); await p.mouse.up(); };
      for (const k of demos.find((d) => d.t === 'go fast')!.s) await draw(k.map(([x, y]) => [pad.x + 40 + x! * 0.1, pad.y + 26 + y! * 0.1]));
      await reads('go fast');
      assert.equal(await p.locator('.mk.sp').count(), 1, 'the space is marked');
      const t = (await p.locator('.mk').last().boundingBox())!;
      await draw(Array.from({ length: 28 }, (_, i) => [i % 2 ? t.x - 4 : t.x + t.width + 4, pad.y + 26 + i * 2.6]));
      await reads('go fas');
      await p.locator('.undo').click();
      await reads('go fast');
      await p.locator('.mk').first().click();
      const other = (await p.locator('.alt button').first().textContent())!;
      await p.locator('.alt button').first().click();
      await reads(`${other}o fast`);
      await p.locator('.wipe').click();
      await draw(Array.from({ length: 12 }, (_, i) => [pad.x + 100, pad.y + 30 + i * 7]));
      await draw(Array.from({ length: 9 }, (_, i) => [pad.x + 80 + i * 5, pad.y + 54]));
      await reads('t');
    }),
    check('the glass reads joined-up writing: a word written in one stroke comes back, every letter has its own mark, crossing out one in the middle leaves the rest and no space, and Undo and a tap work on it', {}, async (p) => {
      await p.goto('/');
      const glass = p.locator('[data-gadget=ink]'), reads = (t: string) => p.waitForFunction((t) => document.querySelector('.ans')!.textContent === t, t, { timeout: 8000 }).catch(async () => assert.fail(`"${await p.locator('.ans').textContent()}" was read, not "${t}"`)).then(() => p.waitForTimeout(400)); // a doubtful word is looked at twice
      await glass.scrollIntoViewIfNeeded();
      const pad = (await p.locator('.pad').boundingBox())!, word = (JSON.parse(readFileSync('src/client/gadgets/demo.json', 'utf8')) as { t: string; w: number; h: number; s: number[][][] }[]).find((d) => d.t === 'cowboy')!, z = 130 / word.h;
      assert.equal(word.s.length, 1, 'the word is one stroke');
      const draw = async (k: number[][]) => { await p.mouse.move(k[0]![0]!, k[0]![1]!); await p.mouse.down(); for (const [x, y] of k.slice(1)) await p.mouse.move(x!, y!); await p.mouse.up(); };
      for (const k of word.s) await draw(k.map(([x, y]) => [pad.x + 40 + x! * z, pad.y + 26 + y! * z]));
      await reads('cowboy');
      const spots = await Promise.all((await p.locator('.mk').all()).map(async (m) => (await m.boundingBox())!));
      assert.equal(spots.length, 6);
      for (let i = 1; i < 6; i++) assert.ok(spots[i]!.x >= spots[i - 1]!.x + spots[i - 1]!.width - 0.5, `mark ${i + 1} starts after mark ${i}`);
      const b = spots[3]!;
      await draw(Array.from({ length: 30 }, (_, i) => [i % 2 ? b.x - 1 : b.x + b.width + 1, pad.y + 24 + i * 3]));
      await reads('cowoy');
      await p.locator('.undo').click();
      await reads('cowboy');
      await p.locator('.mk').nth(3).click();
      const other = (await p.locator('.alt button').first().textContent())!;
      await p.locator('.alt button').first().click();
      await reads(`cow${other}oy`);
    }),
    check('the title block never shares a spot with a light, at any width', {}, async (p) => {
      await p.goto('/');
      for (const [width, height] of [[360, 640], [620, 900], [820, 1100], [870, 700], [1000, 800], [1280, 720], [1440, 900], [1920, 1080]] as const) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction(() => document.querySelector('#wall')!.getAttribute('width') === String(document.documentElement.clientWidth));
        await p.waitForTimeout(300);
        const clash = await p.evaluate(() => {
          const lights = [...document.querySelectorAll('#lights canvas.act, #lights .lw')].map((e) => e.getBoundingClientRect());
          const words = [...document.querySelectorAll('.hero .kicker, .hero .name, .hero .build, .hero .btn')].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); });
          return { lights: document.querySelectorAll('#lights canvas.act').length, met: words.filter((w) => lights.some((l) => l.left < w.right && l.right > w.left && l.top < w.bottom && l.bottom > w.top)).length };
        });
        assert.ok(clash.lights > 0 && clash.met === 0, `${width}: ${JSON.stringify(clash)}`);
      }
    }),
    check('no page shows the House switch while its flag is off', {}, async (p) => {
      for (const u of pages) { await p.goto(u); assert.equal(await p.locator('a[href^="/house"]').count(), 0); }
    }),
  ]);
} finally {
  await browser?.close();
  for (const c of running) try { process.kill(-c.pid!); } catch { /* already gone */ }
}
console.log(failed.length ? `${failed.length} failed` : 'All acceptance checks pass.');
process.exit(failed.length ? 1 : 0);
