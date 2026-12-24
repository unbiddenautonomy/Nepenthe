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
  for (const f of ['rooms', 'posters', 'loops', 'site.yaml', 'floors.yaml', 'themes.yaml', 'paint.yaml', 'brief.yaml', 'office.md', 'answers.yaml']) cpSync(f, join(dir, f), { recursive: true });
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
  assert.deepEqual(d.tuner.map((p) => p.id), ['rangrez', 'slipstream']);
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
  assert.equal(src(), null);
  assert.equal(src(change('site.yaml', 'workers_dev: ""', 'workers_dev: "studio"')), 'https://rangrez.studio.workers.dev/');
  assert.equal(src(undefined, { COPY_RANGREZ: 'http://localhost:3104/' }), 'http://localhost:3104/');
});
