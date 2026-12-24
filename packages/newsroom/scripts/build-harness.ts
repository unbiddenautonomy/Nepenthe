/**
 * Builds the test page into a folder that any static server can serve. Usage: node scripts/build-harness.ts [folder]
 * The trained reader's files are copied from .model, which train-reader or eval-reader fills on its first run.
 */
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import { MODEL } from '../reader/model.ts';

const here = resolve(import.meta.dirname, '..'), out = resolve(process.argv[2] ?? join(here, 'dist/harness')), ort = dirname(createRequire(import.meta.url).resolve('onnxruntime-web/wasm'));
mkdirSync(out, { recursive: true });
const shared = { bundle: true, minify: true, target: 'es2022', legalComments: 'none' } as const;
await build({ ...shared, entryPoints: [join(here, 'harness/main.ts')], format: 'iife', outfile: join(out, 'harness.js') });
// The plain WebAssembly build is half the size of the one with GPU support, which one short line does not need.
await build({ ...shared, entryPoints: [join(here, 'reader/worker.ts')], format: 'esm', outfile: join(out, 'reader-worker.js'), alias: { 'onnxruntime-web/webgpu': 'onnxruntime-web/wasm' }, conditions: ['onnxruntime-web-use-extern-wasm', 'browser'] });
cpSync(join(here, 'harness/index.html'), join(out, 'index.html'));
for (const f of ['neighbours.bin', 'neighbours.json']) cpSync(join(here, 'reader', f), join(out, f));
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) cpSync(join(ort, f), join(out, 'runtime', f));
const model = join(here, '.model', MODEL.name, MODEL.revision);
if (existsSync(model)) cpSync(model, join(out, 'models', MODEL.name), { recursive: true });
else console.warn('The trained reader\'s model is not here yet, so its button will fail. Run train-reader first.');
console.log(`Written to ${out}`);
