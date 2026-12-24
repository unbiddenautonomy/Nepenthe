import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { houseProblems, themeFolders, themeProblems } from '../scripts/theme-rules.ts';
import { writeCube } from './cube.ts';

const root = fileURLToPath(new URL('../themes', import.meta.url));
test('every theme folder keeps the rules', async () => {
  const folders = themeFolders(root);
  assert.equal(folders.length, 3);
  for (const f of folders) assert.deepEqual((await themeProblems(f)).problems, []);
});
test('the house set is whole and keeps the same rules', () => assert.deepEqual(houseProblems(join(root, 'house-set')), []));
test('marble comes first', async () => {
  const all = (await Promise.all(themeFolders(root).map((f) => themeProblems(f)))).map((t) => t.theme).sort((a, b) => a.order - b.order);
  assert.deepEqual(all.map((t) => t.id), ['marble', 'wooden', 'precious-stones']);
});

/** A copy of the marble folder, changed in one way. */
const changed = async (change: (dir: string) => void) => {
  const at = mkdtempSync(join(tmpdir(), 'themes-')), dir = join(at, 'marble');
  cpSync(join(root, 'marble'), dir, { recursive: true }); cpSync(join(root, 'types.ts'), join(at, 'types.ts'));
  mkdirSync(join(dir, 'pieces/phone'), { recursive: true });
  change(dir);
  try { return (await themeProblems(dir)).problems; } finally { rmSync(at, { recursive: true }); }
};
test('finished pieces are welcome', async () => assert.deepEqual(await changed((d) => { writeCube(join(d, 'pieces/king.glb'), { high: 1.2 }); writeCube(join(d, 'pieces/phone/king.glb')); writeCube(join(d, 'pieces/die.glb'), { up: -0.3 }); }), []));
test('a broken rule names the file', async () => {
  const cases: [(d: string) => void, RegExp][] = [
    [(d) => writeCube(join(d, 'pieces/horse.glb')), /^marble\/pieces\/horse\.glb is not a piece/],
    [(d) => writeCube(join(d, 'pieces/king.glb'), { size: 0.9 }), /king\.glb is 0\.90 wide/],
    [(d) => writeCube(join(d, 'pieces/king.glb'), { up: 0.2 }), /king\.glb stands at height 0\.200/],
    [(d) => writeCube(join(d, 'pieces/king.glb'), { slot: 'gold' }), /king\.glb uses a material called "gold"/],
    [(d) => writeCube(join(d, 'pieces/pawn.glb'), { grid: 32 }), /pawn\.glb has 12288 triangles; the limit is 12000/],
    [(d) => writeCube(join(d, 'pieces/phone/pawn.glb'), { grid: 19 }), /phone\/pawn\.glb has 4332 triangles; the limit is 4000/],
    [(d) => rmSync(join(d, 'textures/white.webp')), /textures\/white\.webp is missing/],
    [(d) => rmSync(join(d, 'flat/dark.small.webp')), /flat\/dark\.small\.webp is missing/],
    [(d) => cpSync(join(d, 'textures/white.webp'), join(d, 'textures/spare.webp')), /spare\.webp is used by nothing/],
    [(d) => renameSync(join(d, 'textures/white.webp'), join(d, 'pieces/king.glb')), /king\.glb is not a GLB file/],
  ];
  for (const [change, message] of cases) { const p = await changed(change); assert.ok(p.some((x) => message.test(x)), `${message} not in ${p.join('; ')}`); }
});
