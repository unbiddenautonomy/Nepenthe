import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DataError, loadAll } from '../src/lib/load.ts';
import { contrast, resolvePair } from '../src/lib/paint.ts';

/** A copy of the data files in a temporary folder, with one file changed. */
function change(file: string, from: string | RegExp, to: string) {
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  for (const f of ['rooms', 'posters', 'loops', 'site.yaml', 'floors.yaml', 'themes.yaml', 'paint.yaml', 'words']) cpSync(f, join(dir, f), { recursive: true });
  const text = readFileSync(join(dir, file), 'utf8');
  assert.notEqual(text.replace(from, to), text, 'the test changed nothing');
  writeFileSync(join(dir, file), text.replace(from, to));
  return dir;
}
const breaks = (file: string, from: string | RegExp, to: string, message: RegExp) => assert.throws(() => loadAll(change(file, from, to), {}), (e: Error) => e instanceof DataError && message.test(e.message));

test('the real files load, with eight pinned projects and two of them live', () => {
  const d = loadAll(undefined, {}), pinned = d.projects.filter((p) => p.pin);
  assert.equal(pinned.length, 8);
  assert.deepEqual(pinned.filter((p) => p.status === 'live').map((p) => p.id).sort(), ['rangrez', 'slipstream']);
  assert.deepEqual(d.slider.slice(0, 4).map((p) => p.id), ['rangrez', 'mausam', 'slipstream', 'miyabiwi']);
  assert.equal(d.slider.length, d.projects.filter((p) => p.status === 'live' || p.status === 'building').length);
});
test('a mistake in a project file stops the build and names the file', () => {
  breaks('rooms/rangrez.yaml', 'floor: play', 'floor: attic', /rangrez\.yaml: floor "attic"/);
  breaks('rooms/rangrez.yaml', 'size: m', 'size: xl', /rangrez\.yaml\n\s+size/);
  breaks('rooms/rangrez.yaml', 'title:', 'titel:', /titel/);
  breaks('rooms/rangrez.yaml', /entry:.*\n/, '', /needs an entry/);
  breaks('rooms/rangrez.yaml', 'poster: rangrez.webp', 'poster: gone.webp', /posters\/gone\.webp does not exist/);
  breaks('rooms/rangrez.yaml', 'id: rangrez', 'id: other', /should be other\.yaml/);
});
test('a colour pair that cannot be read stops the build', () => {
  breaks('paint.yaml', '#AF4530', '#C4553B', /text on terracotta .* below 4\.5:1/);
  breaks('rooms/mixit.yaml', 'lime', 'chartreuse', /not on the paint chart/);
});
test('a link in the words to a project that does not exist stops the build', () => {
  breaks('words/plaiground.yaml', 'proof: mausam', 'proof: mausan', /plaiground\.yaml: "mausan" is not a project/);
  breaks('words/plaiground.yaml', 'text: A browser and five minutes', 'text: "A [drone](topgum)"', /"topgum" is not a project/);
});
test('small text passes on the panels in day and night, in all seven accents', () => {
  const css = readFileSync('src/styles/tokens.css', 'utf8');
  const [night, day] = [css.slice(0, css.indexOf(':root[data-theme="light"]')), css.slice(css.indexOf(':root[data-theme="light"]'))] as const;
  const get = (block: string, name: string) => block.match(new RegExp(`--${name}:(#[0-9a-f]{6})`))![1]!;
  const mix = (a: string, share: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * share + 255 * (1 - share)).toString(16).padStart(2, '0')).join('');
  for (const block of [night, day]) for (const text of ['fg', 'soft', 'mute']) for (const under of ['pan', 'pan2', 'solid']) assert.ok(contrast(get(block, text), get(block, under)) >= 4.5, `${text} on ${under}`);
  const accents = [...css.matchAll(/data-accent="(\w+)"\]\{--acc-base:(#\w{6});--acc-day:(#\w{6})/g)];
  assert.equal(accents.length, 7);
  const pastels = [...css.matchAll(/--acc-base:(#\w{6});--acc-day:#\w{6};--pale-ink:(#\w{6});--pale-big:(#\w{6})/g)];
  assert.ok(pastels.length >= accents.length / 2, 'at least half are pastels');
  for (const [, base, ink, big] of pastels) assert.ok(contrast(ink!, base!) >= 7 && contrast(big!, get(day, 'pan')) >= 3, `a button and the name in ${base}`);
  const dots = readFileSync('src/components/Page.astro', 'utf8');
  for (const [, name, base] of accents) assert.ok(new RegExp(`\\['${name}', '\\w+', '${base}'\\]`).test(dots), `the dot for ${name} shows its colour`);
  for (const [, name, base, dayShade] of accents) {
    assert.ok(contrast(dayShade!, get(day, 'pan')) >= 4.5 && contrast(dayShade!, '#ffffff') >= 4.5, `${name} by day`);
    assert.ok(contrast(mix(base!, 0.78), get(night, 'pan')) >= 4.5 && contrast(mix(base!, 0.78), '#04101f') >= 4.5, `${name} by night`);
  }
});
test('every colour in use passes for its text', () => {
  for (const p of loadAll(undefined, {}).projects) {
    assert.ok(contrast(p.colours.wall, p.colours.onWall) >= 4.5, p.id);
    assert.ok(contrast(p.colours.accent, p.colours.onAccent) >= 4.5, p.id);
  }
  assert.equal(contrast('#000000', '#ffffff'), 21);
  assert.throws(() => resolvePair({ structure: { plaster: '#fff', ink: '#000000', brass: '#000000' }, colours: { a: '#777777' } }, ['a', 'a']));
});
test('a live demo has no address until the account is named, and can be pointed at a local copy', () => {
  const src = (root?: string, env = {}) => loadAll(root, env).projects.find((p) => p.id === 'rangrez')!.src;
  assert.equal(src(change('site.yaml', 'workers_dev: unbidden', 'workers_dev: ""')), null);
  assert.equal(src(change('site.yaml', 'workers_dev: unbidden', 'workers_dev: "studio"')), 'https://plaiground-rangrez.studio.workers.dev/');
  assert.equal(src(undefined, { COPY_RANGREZ: 'http://localhost:3104/' }), 'http://localhost:3104/');
});
