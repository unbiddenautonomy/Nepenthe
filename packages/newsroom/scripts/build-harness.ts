/** Builds the harness into one file that opens anywhere. Usage: node scripts/build-harness.ts <file> */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { build } from 'esbuild';

const file = process.argv[2] ?? 'dist/harness.html';
const out = await build({ entryPoints: [`${import.meta.dirname}/../harness/main.ts`], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022' });
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, readFileSync(`${import.meta.dirname}/../harness/index.html`, 'utf8').replace('/*harness*/', () => out.outputFiles[0]!.text.replaceAll('</script', '<\\/script')));
console.log(`Written to ${file}`);
