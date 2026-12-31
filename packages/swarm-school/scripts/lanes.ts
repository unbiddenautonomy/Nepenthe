/**
 * Compiles the twin's fast lanes, `twin/lanes.c`, for WebAssembly.
 *   npm run lanes -w @nepenthe/swarm-school
 *
 * It needs `clang` and `wasm-ld`. The room and its checks need neither, because what this makes is kept beside its source,
 * with a fingerprint of the text it was made from. A test compares the two, so a change to the source or to a constant
 * that is not compiled again is caught.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { cConstants } from '../gpu/constants.ts';
import { fingerprint } from '../core/rng.ts';

const at = (name: string) => new URL(`../twin/${name}`, import.meta.url);
/** The whole text that is compiled. */
export const laneSource = (): string => `${cConstants()}\n#line 1 "lanes.c"\n${readFileSync(at('lanes.c'), 'utf8')}`;

/** What the last compilation left: the module, and the fingerprint of the text it was made from. */
export const compiled = (): { module: WebAssembly.Module; from: string } => ({ module: new WebAssembly.Module(readFileSync(at('lanes.wasm'))), from: (JSON.parse(readFileSync(at('lanes.json'), 'utf8')) as { from: string }).from });

if (import.meta.main) {
  const folder = mkdtempSync(join(tmpdir(), 'lanes-')), from = join(folder, 'lanes.c'), to = join(folder, 'lanes.wasm'), source = laneSource();
  writeFileSync(from, source);
  // No sum may be fused or put in another order, or the bits would differ from the twin's.
  execFileSync('clang', ['--target=wasm32', '-O3', '-msimd128', '-ffp-contract=off', '-fno-math-errno', '-fno-builtin', '-nostdlib', '-Wall', '-Wno-psabi', '-Wl,--no-entry', '-Wl,--strip-all', '-Wl,-z,stack-size=131072', '-o', to, from], { stdio: 'inherit' });
  const made = readFileSync(to); writeFileSync(at('lanes.wasm'), made);
  writeFileSync(at('lanes.json'), `${JSON.stringify({ from: fingerprint(source), with: execFileSync('clang', ['--version'], { encoding: 'utf8' }).split('\n')[0] }, null, 2)}\n`);
  rmSync(folder, { recursive: true }); console.log(`twin/lanes.wasm: ${(made.length / 1000).toFixed(1)} KB, and ${(gzipSync(made, { level: 9 }).length / 1000).toFixed(1)} KB compressed.`);
}
